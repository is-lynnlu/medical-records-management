import { readFile, writeFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;
await import("../assets/record-crypto.js");

const [, , inputPath, existingPath = "data/encrypted-updates.js", outputPath] = process.argv;
if (!inputPath || !outputPath || outputPath === existingPath) {
  console.error("Usage: node tools/encrypt-public-update.mjs update.json data/encrypted-updates.js output.js");
  process.exit(1);
}

const source = await readFile(existingPath, "utf8");
const matched = source.match(/^\s*window\.encryptedMedicalRecordUpdates\s*=\s*(\[[\s\S]*\]);\s*window\.medicalRecordUpdateKey\s*=\s*(\{[\s\S]*\});\s*$/);
if (!matched) throw new Error("Update file is missing its configured public key or has an invalid format.");
const updates = JSON.parse(matched[1]);
const config = JSON.parse(matched[2]);
if (!Array.isArray(updates)) throw new Error("Invalid update history.");
const payload = JSON.parse(await readFile(inputPath, "utf8"));
if (!payload || !Array.isArray(payload.records) || !payload.records.every(record => record.id && record.date && record.type)) {
  throw new Error("Input must contain records with stable id, date and type.");
}
if (Object.keys(payload.presentationPatch || {}).some(k => /^calendar/i.test(k) || k === "s1Ranges") || payload.calendarOverrides || payload.scope === "calendar-v1") {
  throw new Error("Use tools/encrypt-calendar.mjs for calendar changes; split mixed updates.");
}
const pack = await MedicalRecordCrypto.encryptUpdate(config, payload);
const result = "window.encryptedMedicalRecordUpdates = " + JSON.stringify([...updates, pack]) + ";\n" +
  "window.medicalRecordUpdateKey = " + JSON.stringify(config) + ";\n";
await writeFile(outputPath, result, {flag: "wx", mode: 0o600});
console.log("Encrypted update appended to " + outputPath + ".");
