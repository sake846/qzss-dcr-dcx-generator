import assert from 'node:assert/strict';
import fs from 'node:fs';
import { encodeDcr } from '../js/dcr-encoder.js';
import { encodeDcx } from '../js/dcx-encoder.js';
import { createDefaultDcrState, createDefaultDcxState } from '../js/presets.js';

const dcrTables = JSON.parse(fs.readFileSync(new URL('../data/dcr-tables.json', import.meta.url), 'utf8'));
const dcxTables = JSON.parse(fs.readFileSync(new URL('../data/dcx-tables.json', import.meta.url), 'utf8'));

const generated = [];

// Test all 12 DCR disaster categories
const dcCodes = [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 14];
for (const dc of dcCodes) {
  const state = createDefaultDcrState();
  state.dc = dc;
  const res = encodeDcr(state, dcrTables);
  assert.equal(res.nmea.length, 76, `DCR Dc=${dc} NMEA length must be 76`);
  assert.equal(res.hex63.length, 63, `DCR Dc=${dc} hex63 length must be 63`);
  assert.equal(res.hex64.length, 64, `DCR Dc=${dc} hex64 length must be 64`);
  assert.match(res.hexSpaced, /^[0-9A-F]{2}( [0-9A-F]{2}){31}$/, `DCR Dc=${dc} hexSpaced format`);
  assert.equal(res.binary250.length, 250, `DCR Dc=${dc} binary length must be 250`);
  assert.match(res.nmea, /^\$QZQSM,\d{2},[0-9A-F]{63}\*[0-9A-F]{2}$/);
  generated.push({ label: `DCR Dc=${dc}`, nmea: res.nmea });
}

// Test all DCX modes
const dcxCases = [
  { name: 'DCX J-Alert (Pref)', mutate: (s) => { s.mode = 'j_alert'; s.jAlertListType = 'pref'; } },
  { name: 'DCX J-Alert (City)', mutate: (s) => { s.mode = 'j_alert'; s.jAlertListType = 'city'; } },
  { name: 'DCX L-Alert (Ex1)', mutate: (s) => { s.mode = 'l_alert'; s.lAlertUseEllipse = false; } },
  { name: 'DCX L-Alert (Ellipse)', mutate: (s) => { s.mode = 'l_alert'; s.lAlertUseEllipse = true; } },
  { name: 'DCX LocalGov (+AddEllipse)', mutate: (s) => { s.mode = 'local_gov'; s.localGovUseAdditionalEllipse = true; } },
  { name: 'DCX Outside Japan', mutate: (s) => { s.mode = 'outside_japan'; s.a2 = 10; s.a3 = 1; s.a9 = 0; } },
  { name: 'DCX Null Message', mutate: (s) => { s.mode = 'null_msg'; } },
];

for (const tc of dcxCases) {
  const state = createDefaultDcxState();
  tc.mutate(state);
  const res = encodeDcx(state, dcxTables);
  assert.equal(res.nmea.length, 76, `${tc.name} NMEA length must be 76`);
  assert.equal(res.hex63.length, 63, `${tc.name} hex63 length must be 63`);
  assert.match(res.hexSpaced, /^[0-9A-F]{2}( [0-9A-F]{2}){31}$/, `${tc.name} hexSpaced format`);
  assert.equal(res.binary250.length, 250, `${tc.name} binary length must be 250`);
  assert.match(res.nmea, /^\$QZQSM,\d{2},[0-9A-F]{63}\*[0-9A-F]{2}$/);
  generated.push({ label: tc.name, nmea: res.nmea });
}

console.log(JSON.stringify(generated, null, 2));
