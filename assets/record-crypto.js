(function (root) {
  "use strict";
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const keyAlgorithm = {name: "RSA-OAEP", hash: "SHA-256"};
  const keyType = "RSA-OAEP-3072-SHA256";
  const iterations = 600000;
  const from64 = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
  const to64 = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
  const random = length => crypto.getRandomValues(new Uint8Array(length));

  function join(data, tag) {
    const bytes = from64(data), tail = from64(tag);
    const result = new Uint8Array(bytes.length + tail.length);
    result.set(bytes);
    result.set(tail, bytes.length);
    return result;
  }

  async function passwordKey(password, salt, count, usage) {
    const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({name: "PBKDF2", salt, iterations: count, hash: "SHA-256"},
      material, {name: "AES-GCM", length: 256}, false, [usage]);
  }

  function context(label, id) {
    return encoder.encode(label + ":" + id);
  }

  async function splitCipher(key, iv, data, additionalData) {
    const cipher = new Uint8Array(await crypto.subtle.encrypt(
      {name: "AES-GCM", iv, additionalData}, key, data));
    return {iv: to64(iv), tag: to64(cipher.slice(-16)), data: to64(cipher.slice(0, -16))};
  }

  async function decryptCipher(key, pack, additionalData) {
    const params = {name: "AES-GCM", iv: from64(pack.iv)};
    if (additionalData) params.additionalData = additionalData;
    return new Uint8Array(await crypto.subtle.decrypt(params, key, join(pack.data, pack.tag)));
  }

  async function decryptLegacy(pack, password) {
    if (pack.version !== 1 || pack.kdf !== "PBKDF2-SHA256") throw new Error("Unsupported legacy update");
    const key = await passwordKey(password, from64(pack.salt), pack.iterations, "decrypt");
    return JSON.parse(decoder.decode(await decryptCipher(key, pack)));
  }

  async function keyId(spki) {
    return to64(new Uint8Array(await crypto.subtle.digest("SHA-256", spki)));
  }

  async function importPublic(config) {
    if (!config || config.version !== 1 || config.algorithm !== keyType) throw new Error("Update key is not configured");
    const spki = from64(config.publicKey);
    if (await keyId(spki) !== config.id) throw new Error("Update key fingerprint mismatch");
    const key = await crypto.subtle.importKey("spki", spki, keyAlgorithm, false, ["encrypt"]);
    if (key.algorithm.modulusLength !== 3072) throw new Error("Unexpected key size");
    return key;
  }

  async function unlockPrivate(config, password) {
    await importPublic(config);
    const pack = config.privateKey;
    if (!pack || pack.version !== 1 || pack.kdf !== "PBKDF2-SHA256" || pack.iterations !== iterations) {
      throw new Error("Unsupported private-key protection");
    }
    const key = await passwordKey(password, from64(pack.salt), pack.iterations, "decrypt");
    const pkcs8 = await decryptCipher(key, pack, context("medical-record-private-key", config.id));
    try {
      return await crypto.subtle.importKey("pkcs8", pkcs8, keyAlgorithm, false, ["decrypt"]);
    } finally {
      pkcs8.fill(0);
    }
  }

  async function encryptUpdate(config, payload) {
    const publicKey = await importPublic(config);
    const raw = random(32);
    try {
      const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
      const wrapped = new Uint8Array(await crypto.subtle.encrypt({name: "RSA-OAEP"}, publicKey, raw));
      const cipher = await splitCipher(key, random(12), encoder.encode(JSON.stringify(payload)),
        context("medical-record-update-v2", config.id));
      return {version: 2, algorithm: "RSA-OAEP-SHA256+A256GCM", keyId: config.id, wrappedKey: to64(wrapped), ...cipher};
    } finally {
      raw.fill(0);
    }
  }

  async function decryptUpdate(config, privateKey, pack) {
    if (pack.version !== 2 || pack.algorithm !== "RSA-OAEP-SHA256+A256GCM" || pack.keyId !== config.id) {
      throw new Error("Unsupported update key");
    }
    const raw = new Uint8Array(await crypto.subtle.decrypt({name: "RSA-OAEP"}, privateKey, from64(pack.wrappedKey)));
    try {
      if (raw.length !== 32) throw new Error("Unexpected data key size");
      const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
      return JSON.parse(decoder.decode(await decryptCipher(key, pack, context("medical-record-update-v2", config.id))));
    } finally {
      raw.fill(0);
    }
  }

  async function createConfig(password) {
    const pair = await crypto.subtle.generateKey(
      {...keyAlgorithm, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1])}, true, ["encrypt", "decrypt"]);
    const spki = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
    const id = await keyId(spki);
    const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
    const salt = random(16);
    let cipher;
    try {
      const key = await passwordKey(password, salt, iterations, "encrypt");
      cipher = await splitCipher(key, random(12), pkcs8, context("medical-record-private-key", id));
    } finally {
      pkcs8.fill(0);
    }
    const config = {version: 1, algorithm: keyType, id, publicKey: to64(spki),
      privateKey: {version: 1, kdf: "PBKDF2-SHA256", iterations, salt: to64(salt), ...cipher}};
    const privateKey = await unlockPrivate(config, password);
    const challenge = {challenge: to64(random(32))};
    const probe = await encryptUpdate(config, challenge);
    if ((await decryptUpdate(config, privateKey, probe)).challenge !== challenge.challenge) {
      throw new Error("Update key verification failed");
    }
    return config;
  }

  root.MedicalRecordCrypto = Object.freeze({decryptLegacy, createConfig, importPublic, unlockPrivate, encryptUpdate, decryptUpdate});
})(globalThis);
