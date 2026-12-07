(function () {
  "use strict";
  const field = document.getElementById("password");
  const button = document.getElementById("generate");
  const status = document.getElementById("status");
  const result = document.getElementById("result");
  const output = document.getElementById("configuration");
  const copy = document.getElementById("copy");
  const packs = window.encryptedMedicalRecordUpdates;
  if (window.medicalRecordUpdateKey) {
    status.textContent = "已经配置自动更新，无需再次操作。";
    field.disabled = true;
    return;
  }
  if (!globalThis.crypto?.subtle || !window.MedicalRecordCrypto || !Array.isArray(packs) || !packs.length ||
      packs.some(pack => pack.version !== 1)) {
    status.textContent = "未能加载并验证现有病历，请刷新页面后重试。";
    return;
  }
  status.textContent = "";
  button.disabled = false;
  button.addEventListener("click", async () => {
    if (!field.value) {
      status.textContent = "请输入病历访问密码。";
      field.focus();
      return;
    }
    button.disabled = true;
    result.hidden = true;
    output.value = "";
    let password = field.value;
    field.value = "";
    status.textContent = "正在核验已有病历并生成配置，请稍候…";
    try {
      for (const pack of packs) await MedicalRecordCrypto.decryptLegacy(pack, password);
      const config = await MedicalRecordCrypto.createConfig(password);
      output.value = JSON.stringify(config);
      result.hidden = false;
      status.textContent = "配置已生成并通过加密回验。请复制配置，粘贴回 ChatGPT 对话。";
    } catch (error) {
      status.textContent = error.name === "OperationError"
        ? "访问密码未通过现有病历验证，请重试。"
        : "配置未生成，请刷新页面后重试。";
    } finally {
      password = "";
      button.disabled = false;
    }
  });
  field.addEventListener("keydown", event => {
    if (event.key === "Enter" && !button.disabled) button.click();
  });
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(output.value);
      status.textContent = "已复制。请粘贴回 ChatGPT 对话。";
    } catch {
      output.focus();
      output.select();
      status.textContent = "已选中配置。按 Command+C 复制，再粘贴回对话。";
    }
  });
})();