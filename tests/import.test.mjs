// Unit-Tests für CSV-Import und Tags.  Ausführen:  node --test tests/
// Lädt den Block zwischen CORE-START und CORE-END direkt aus index.html.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const src = html.slice(html.indexOf('/* CORE-START'), html.indexOf('/* CORE-END'));
// im selben Kontext laden (sonst schlagen deepStrictEqual-Vergleiche von Arrays fehl)
const core = vm.runInThisContext(`(() => { ${src}
  return ({parseHeaders, guessDelimiter, parseCSV, parseImportFile, parseTags, tagsToString, kapitelInfo, kapitelLabel,
    importRecords, buildTagTree, matchesFilter, prioOrder, prioFaktor, plainToHtml, htmlToPlain, legacyToHtml}); })()`);
const fixture = readFileSync(new URL('./fixtures/ing2_first20.csv', import.meta.url), 'utf8');

// Minimaler Karten-Speicher wie in der App
function makeStore(){
  const cards = [];
  const create = r => { const c = {id: `c${cards.length}`, ...r, freieTags: [...r.freieTags], state: 'new', reps: 0, lapses: 0, s: 0, d: 0, due: 0}; cards.push(c); return c; };
  return {cards, create};
}

test('Kopfzeilen: #separator, #html und #tags column werden ausgewertet', () => {
  const meta = core.parseHeaders(fixture);
  assert.equal(meta.separator, ';');
  assert.equal(meta.html, true);
  assert.equal(meta.tagsColumn, 3);

  const r = core.parseImportFile(fixture);
  assert.equal(r.records.length, 17, '20 Zeilen minus 3 Kopfzeilen');
  assert.ok(r.records.every(x => !x.frage.startsWith('#')), 'Kopfzeilen sind keine Karten');
  assert.equal(r.records[0].frage, 'Welchem Hauptzweck dienen Verschiebungsmessungen?');
  assert.equal(r.skipped.length, 0);
});

test('Kopfzeilen: andere Schreibweisen und fehlende Kopfzeilen', () => {
  assert.equal(core.parseHeaders('#separator:Tab\n#html:false\na\tb').separator, '\t');
  assert.equal(core.parseHeaders('#separator:Comma\n').separator, ',');
  const none = core.parseHeaders('Frage;Antwort\n');
  assert.deepEqual([none.separator, none.html, none.tagsColumn], [null, false, null]);
  assert.equal(core.guessDelimiter('a;b, c\n'), ';', 'ohne #separator ist Semikolon Standard');
});

test('Felder in Anführungszeichen (RFC 4180)', () => {
  const r = core.parseImportFile(fixture);
  const card = r.records.find(x => x.frage.startsWith('Welche drei Verschiebungskomponenten'));
  assert.equal(card.antwort, 'Breitenänderung (Δw), Höhenversatz (Δv) und Scherung (Δu).<br><img src="Ing2_S0020.png">');

  const rows = core.parseCSV('"a;b";"Er sagte ""hallo"""\n"mehr-\nzeilig";x\nohne;"";leer\n', ';');
  assert.deepEqual(rows, [['a;b', 'Er sagte "hallo"'], ['mehr-\nzeilig', 'x'], ['ohne', '', 'leer']]);
  assert.deepEqual(core.parseCSV('a;b\r\n\r\nc;d', ';'), [['a', 'b'], ['c', 'd']], 'CRLF und Leerzeilen');
});

test('Datei ohne #tags-Header: keine Tag-Auswertung, Standardwerte', () => {
  const r = core.parseImportFile('Was ist 1 < 2?;wahr & richtig;Ing2::01_X Wichtigkeit::hoch\nNur zwei;Spalten\n');
  assert.equal(r.records.length, 2);
  for(const x of r.records){
    assert.equal(x.wichtigkeit, 'mittel');
    assert.equal(x.fach, null);
    assert.equal(x.kapitel, null);
    assert.deepEqual(x.freieTags, []);
  }
  assert.equal(r.records[0].frage, 'Was ist 1 &lt; 2?', 'ohne #html:true wird Text als Klartext behandelt');
  assert.equal(r.records[0].antwort, 'wahr &amp; richtig');
});

test('Mehrere Tags in einer Spalte', () => {
  const t = core.parseTags('Ing2::01_Verschiebungsmessungen Wichtigkeit::hoch Klausur2025');
  assert.equal(t.fach, 'Ing2');
  assert.equal(t.kapitel, '01_Verschiebungsmessungen');
  assert.equal(t.kapitelNr, 1);
  assert.equal(t.wichtigkeit, 'hoch');
  assert.deepEqual(t.freieTags, ['Klausur2025']);
  assert.equal(core.parseTags('  Wichtigkeit::niedrig   Ing2::R2_OeGG  ').wichtigkeit, 'niedrig', 'Reihenfolge/Leerraum egal');
  assert.equal(core.parseTags('').wichtigkeit, 'mittel', 'Standard: mittel');
});

test('Hierarchische Tags: Kapitelnummer, Typ, Anzeige und Tag-Baum', () => {
  assert.deepEqual(core.kapitelInfo('05_Beweissicherung'), {nr: 5, typ: 'vorlesung'});
  assert.deepEqual(core.kapitelInfo('R6_Normen_EC7'), {nr: 106, typ: 'reader'});
  assert.equal(core.kapitelLabel('R1_TP-BF-StB_C15_C18_Extensometer_Konvergenz'), 'R1 TP-BF-StB C15 C18 Extensometer Konvergenz');

  const cards = [
    ...core.parseImportFile(fixture).records,
    ...['Ing2::R1_Reader', 'Ing2::02_Sondierungen', 'Ing1::01_Grundlagen'].map(t => ({frage: 'x', ...core.parseTags(t)})),
  ];
  const tree = core.buildTagTree(cards);
  assert.deepEqual(tree.map(f => f.name), ['Ing1', 'Ing2']);
  const ing2 = tree[1];
  assert.deepEqual(ing2.kapitel.map(k => k.name), ['01_Verschiebungsmessungen', '02_Sondierungen', 'R1_Reader'], 'Vorlesung vor Reader, nach Nummer');
  assert.equal(ing2.kapitel[0].count, 17);
  assert.equal(ing2.kapitel[0].label, '01 Verschiebungsmessungen');
  assert.equal(ing2.kapitel[2].typ, 'reader');

  const f = {faecher: [], kapitel: ['Ing2::02_Sondierungen'], wichtigkeit: [], quelle: 'alle'};
  assert.equal(cards.filter(c => core.matchesFilter(c, f)).length, 1, 'Filter nach einzelnem Kapitel');
  assert.equal(cards.filter(c => core.matchesFilter(c, {faecher: ['Ing2']})).length, 19, 'Filter nach Fach');
  assert.equal(cards.filter(c => core.matchesFilter(c, {quelle: 'reader'})).length, 1, 'nur Reader');
  assert.equal(cards.filter(c => core.matchesFilter(c, {wichtigkeit: ['niedrig']})).length, 3, 'Fixture enthält 3× niedrig');
});

test('Unbekannte Tags werden als freie Tags gespeichert', () => {
  const t = core.parseTags('Prüfungsrelevant A::B::C Wichtigkeit::sehrhoch Ing2::03_Bohrungen Ing2::04_Methoden');
  assert.deepEqual(t.freieTags, ['Prüfungsrelevant', 'A::B::C', 'Wichtigkeit::sehrhoch', 'Ing2::04_Methoden']);
  assert.equal(t.wichtigkeit, 'mittel');
  assert.equal(t.kapitel, '03_Bohrungen');
  assert.equal(core.tagsToString(t), 'Ing2::03_Bohrungen Wichtigkeit::mittel Prüfungsrelevant A::B::C Wichtigkeit::sehrhoch Ing2::04_Methoden');
});

test('Re-Import: keine Duplikate, Antwort/Tags aktualisiert, Lernfortschritt bleibt', () => {
  const store = makeStore();
  const first = core.importRecords(store.cards, core.parseImportFile(fixture).records, store.create);
  assert.deepEqual(first, {neu: 17, aktualisiert: 0, unveraendert: 0});

  // Lernfortschritt simulieren
  const c0 = store.cards[0];
  Object.assign(c0, {state: 'review', reps: 5, lapses: 1, s: 12.3, d: 4.2, due: 123456});

  const again = core.importRecords(store.cards, core.parseImportFile(fixture).records, store.create);
  assert.deepEqual(again, {neu: 0, aktualisiert: 0, unveraendert: 17}, 'gleiche Datei erneut');
  assert.equal(store.cards.length, 17);

  // geänderte Datei: Antwort + Tags geändert, Leerzeichen um die Frage, eine neue Karte
  const changed = fixture
    .replace('Der Bestimmung der Verschiebungsgröße', 'GEÄNDERT: Bestimmung der Verschiebungsgröße')
    .replace('Welchem Hauptzweck dienen Verschiebungsmessungen?', '  Welchem Hauptzweck dienen Verschiebungsmessungen?  ')
    .replace(/(Ing2::01_Verschiebungsmessungen) Wichtigkeit::hoch/, '$1 Wichtigkeit::niedrig Neu')
    + '\nGanz neue Frage?;Antwort;Ing2::R3_Fachartikel_Monitoring Wichtigkeit::hoch\n';
  const third = core.importRecords(store.cards, core.parseImportFile(changed).records, store.create);
  assert.equal(third.neu, 1);
  assert.equal(third.aktualisiert, 1);
  assert.equal(store.cards.length, 18, 'keine Duplikate');
  assert.match(c0.antwort, /^GEÄNDERT/);
  assert.equal(c0.wichtigkeit, 'niedrig');
  assert.deepEqual(c0.freieTags, ['Neu']);
  assert.deepEqual([c0.state, c0.reps, c0.lapses, c0.s, c0.d, c0.due], ['review', 5, 1, 12.3, 4.2, 123456], 'Lernfortschritt unverändert');

  // dieselbe Frage zweimal in einer Datei -> nur eine Karte
  const s2 = makeStore();
  const dup = core.importRecords(s2.cards, core.parseImportFile('a;1\na ;2\n').records, s2.create);
  assert.equal(s2.cards.length, 1);
  assert.equal(s2.cards[0].antwort, '2');
  assert.deepEqual(dup, {neu: 1, aktualisiert: 1, unveraendert: 0});
});

test('Priorisierung: hoch wird bei neuen Karten häufiger gewählt, Intervall-Faktor', () => {
  const cards = [];
  for(let i = 0; i < 30; i++) cards.push({ord: i, wichtigkeit: ['hoch', 'mittel', 'niedrig'][i % 3]});
  const first12 = core.prioOrder(cards, {hoch: 3, mittel: 2, niedrig: 1}).slice(0, 12).map(c => c.wichtigkeit);
  const n = w => first12.filter(x => x === w).length;
  assert.deepEqual([n('hoch'), n('mittel'), n('niedrig')], [6, 4, 2]);

  // Schrittweise einführen wie in der App (je Aufruf nur die noch neuen Karten): Verhältnis muss erhalten bleiben
  const gew = {hoch: 3, mittel: 2, niedrig: 1}, seq = [];
  const pool = cards.map(c => ({...c, state: 'new'}));
  for(let k = 0; k < 12; k++){
    const next = core.prioOrder(pool.filter(c => c.state === 'new'), gew, pool)[0];
    next.state = 'learning'; seq.push(next.wichtigkeit);
  }
  const m = w => seq.filter(x => x === w).length;
  assert.deepEqual([m('hoch'), m('mittel'), m('niedrig')], [6, 4, 2], 'auch bei schrittweiser Einführung 3:2:1');
  assert.ok(core.prioFaktor('hoch', {hoch: 3, mittel: 2, niedrig: 1}, 1) < 1);
  assert.ok(core.prioFaktor('niedrig', {hoch: 3, mittel: 2, niedrig: 1}, 1) > 1);
  assert.equal(core.prioFaktor('hoch', {hoch: 3, mittel: 2, niedrig: 1}, 0), 1, 'Stärke 0 = aus');
});

test('HTML-Hilfen: Klartext, Vorschau, Migration alter Karten', () => {
  assert.equal(core.htmlToPlain('A<br><b>B</b> <img src="x.png"> &amp; C'), 'A B 🖼️ & C');
  assert.equal(core.legacyToHtml('a < b\n<b>fett</b> <img src="x.png">'), 'a &lt; b<br><b>fett</b> <img src="x.png">');
});
