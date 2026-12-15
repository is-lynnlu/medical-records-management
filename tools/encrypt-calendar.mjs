import {readFile, writeFile} from 'node:fs/promises';
import {webcrypto} from 'node:crypto';
globalThis.crypto ??= webcrypto;
await import('../assets/record-crypto.js');

const [, , input, output] = process.argv;
if (!input || !output) throw new Error('Usage: node tools/encrypt-calendar.mjs days.json new-calendar.json');
const read = path => readFile(path, 'utf8');
const days = JSON.parse(await read(input));
if (!days || typeof days !== 'object' || Array.isArray(days) || !Object.keys(days).length) throw new Error('Missing days');
for (const [day, items] of Object.entries(days)) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0,10) !== day || !Array.isArray(items) ||
      !items.every(x => typeof x === 'string' && x.trim()) || new Set(items).size !== items.length)
    throw new Error('Invalid calendar day or events');
}
const calendar = JSON.parse(await read('data/encrypted-calendar.json'));
const source = await read('data/encrypted-updates.js');
const match = source.match(/^\s*window\.encryptedMedicalRecordUpdates\s*=\s*(\[[\s\S]*\]);\s*window\.medicalRecordUpdateKey\s*=\s*(\{[\s\S]*\});\s*$/);
if (!match) throw new Error('Invalid record container');
const history = JSON.parse(match[1]);
if (calendar.version !== 1 || !Array.isArray(calendar.updates) || !calendar.legacyTags?.length ||
    !calendar.legacyTags.every((tag,i) => tag === history[i]?.tag)) throw new Error('Calendar history mismatch');
const pack = await MedicalRecordCrypto.encryptUpdate(JSON.parse(match[2]), {scope:'calendar-v1', days});
calendar.updates.push(pack);
await writeFile(output, JSON.stringify(calendar,null,2)+'\n', {flag:'wx',mode:0o600});
