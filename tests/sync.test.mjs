// Unit-Tests für den Geräte-Abgleich.  Ausführen:  node --test tests/*.test.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const src = html.slice(html.indexOf('/* CORE-START'), html.indexOf('/* CORE-END'));
const {mergeStates, eigeneDays, sumDays, sumXp, stableJson} = vm.runInThisContext(`(() => { ${src}
  return {mergeStates, eigeneDays, sumDays, sumXp, stableJson}; })()`);

const card = (id, o = {}) => ({id, deck: 'd', frage: id + '?', antwort: 'A', state: 'new', reps: 0, last: 0, created: 1, cm: 1, pm: 0, ...o});
const deck = (id = 'd', o = {}) => ({id, name: 'Ing2', created: 1, m: 1, ...o});
const st = (cards, o = {}) => ({decks: {d: deck()}, cards: Object.fromEntries(cards.map(c => [c.id, c])), geloescht: {}, alias: {}, geraete: {}, settings: {}, settingsM: 0, ...o});
const tag = (rev, o = {}) => ({rev, nw: 0, ok: rev, rr: 0, rok: 0, xp: rev*3, secs: rev*5, deck: {d: {n: rev, r: 0}}, ...o});

test('Verschiedene Karten auf zwei Geräten gelernt: beide Fortschritte bleiben', () => {
  const m = mergeStates(st([card('a', {state: 'review', reps: 2, pm: 50}), card('b')]), st([card('a'), card('b', {state: 'review', reps: 4, pm: 60})]), 'ipad');
  assert.equal(m.cards.a.reps, 2); assert.equal(m.cards.b.reps, 4);
});
test('Gleiche Karte: letzte Bewertung zählt, Inhalt und Fortschritt unabhängig', () => {
  const m = mergeStates(st([card('a', {reps: 3, pm: 100})]), st([card('a', {reps: 9, pm: 90, antwort: 'neu', cm: 200})]), 'ipad');
  assert.equal(m.cards.a.reps, 3); assert.equal(m.cards.a.antwort, 'neu');
});
test('Ergebnis ist auf beiden Geräten gleich und wiederholbar', () => {
  const a = st([card('a', {reps: 1, pm: 5}), card('x')]), b = st([card('a', {reps: 2, pm: 5}), card('y')]);
  const ab = mergeStates(a, b, 'g1'), ba = mergeStates(b, a, 'g2');
  assert.equal(stableJson(ab.cards), stableJson(ba.cards));
  assert.equal(stableJson(mergeStates(ab, ab, 'g1')), stableJson(ab));
});
test('Löschen wird übertragen, aber nicht gegen spätere Änderung', () => {
  const r = st([], {geloescht: {a: 100, b: 100}});
  const m = mergeStates(st([card('a', {pm: 50}), card('b', {pm: 150})]), r, 'ipad');
  assert.equal(m.cards.a, undefined); assert.ok(m.cards.b); assert.equal(m.geloescht.b, undefined);
  const leer = mergeStates(st([card('a')]), {...st([]), decks: {}, geloescht: {a: 100, d: 100}}, 'ipad');
  assert.deepEqual([Object.keys(leer.cards), Object.keys(leer.decks)], [[], []]);
});
test('Dieselbe CSV auf beiden Geräten importiert: keine Duplikate, Fortschritt bleibt', () => {
  const l = {...st([card('l1', {deck: 'dl', frage: 'Q ', reps: 5, pm: 9, created: 3})]), decks: {dl: deck('dl', {created: 3})}, geraete: {ipad: {'2026-01-01': tag(1, {deck: {dl: {n: 1, r: 0}}})}}};
  const r = {...st([card('r1', {deck: 'dr', frage: 'Q', created: 2})]), decks: {dr: deck('dr', {created: 2})}};
  const m = mergeStates(l, r, 'ipad');
  assert.deepEqual([Object.keys(m.decks), Object.keys(m.cards)], [['dr'], ['r1']]);
  assert.equal(m.cards.r1.reps, 5); assert.equal(m.cards.r1.deck, 'dr');
  assert.deepEqual(m.geraete.ipad['2026-01-01'].deck, {dr: {n: 1, r: 0}});
  // Drittes Gerät kennt noch die alte ID und hat danach weitergelernt
  const c = mergeStates({...l, cards: {l1: {...l.cards.l1, reps: 6, pm: 20}}}, m, 'laptop');
  assert.deepEqual(Object.keys(c.cards), ['r1']); assert.equal(c.cards.r1.reps, 6);
});
test('Statistik wird pro Gerät addiert und nicht doppelt gezählt', () => {
  const k = '2026-01-01';
  let m = mergeStates(st([], {geraete: {ipad: {[k]: tag(10)}}}), st([], {geraete: {laptop: {[k]: tag(4)}}}), 'ipad');
  let ges = sumDays(Object.values(m.geraete));
  assert.equal(ges[k].rev, 14); assert.equal(sumXp(ges), 42); assert.equal(ges[k].deck.d.n, 14);
  const fremd = {laptop: m.geraete.laptop};
  ges[k].rev++; ges[k].xp += 3;                     // eine weitere Karte am iPad
  assert.equal(eigeneDays(ges, fremd)[k].rev, 11);
  m = mergeStates(st([], {geraete: {ipad: eigeneDays(ges, fremd), ...fremd}}), m, 'ipad');
  assert.equal(sumDays(Object.values(m.geraete))[k].rev, 15);
});
test('Per Backup kopierter Stand zählt bei der ersten Verbindung nicht doppelt', () => {
  const k = '2026-01-01', r = st([], {geraete: {ipad: {[k]: tag(10)}}});
  const m = mergeStates(st([], {geraete: {laptop: {[k]: tag(10), '2026-01-02': tag(2)}}}), r, 'laptop', true);
  assert.equal(sumDays(Object.values(m.geraete))[k].rev, 10);
  assert.equal(m.geraete.laptop['2026-01-02'].rev, 2);
});
