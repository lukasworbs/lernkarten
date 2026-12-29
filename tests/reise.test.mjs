// Die Level-Geschichte: vollständig, ohne Dopplungen, schon erreichte Level bleiben gleich.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
new Function(html.match(/<script>\n([\s\S]*)<\/script>/)[1]);   // Syntax der ganzen App
const {REISE, STATIONEN, playerLevel} = new Function(html.match(/const REISE = [\s\S]*?\n\];\nconst STATIONEN.*\nconst station.*\n/)[0]
  + html.match(/^function playerLevel.*$/m)[0] + '; return {REISE, STATIONEN, playerLevel}')();

test('Jedes Level hat Titel, Symbol und Satz, Titel und Symbole sind eindeutig', () => {
  for(const s of STATIONEN) assert.ok(s.name && s.symbol && s.text.endsWith('.') || s.text.endsWith('?'), s.name);
  for(const f of ['name', 'symbol']) assert.equal(new Set(STATIONEN.map(s => s[f])).size, STATIONEN.length, f);
  assert.equal(new Set(REISE.map(k => k.kapitel)).size, REISE.length);
});
test('Die ersten zwölf Level sind unverändert, die XP-Schwellen auch', () => {
  assert.deepEqual(STATIONEN.slice(0, 12).map(s => s.name), ['Keimling','Sprössling','Knospe','Blüte','Bäumchen','Wald','Hügel','Gipfel','Stern','Komet','Galaxie','Universum']);
  assert.deepEqual([899, 900, 3299, 3300].map(x => playerLevel(x).L), [5, 6, 11, 12]);
});
test('Nach dem letzten Kapitel zählt das Level weiter und der Titel bleibt', () => {
  const p = playerLevel(200000);
  assert.ok(p.L > STATIONEN.length); assert.equal(p.title, `${STATIONEN.at(-1).name} ${STATIONEN.at(-1).symbol}`);
});
