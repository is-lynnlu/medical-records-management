# Medical Records Management

加密病历管理网页。

- 原有病历及历史增量继续使用访问密码解锁。
- 新增病历可采用公钥加密，网页使用原有访问密码解锁私钥并读取记录。
- 后续增量数据统一保存在 `data/encrypted-updates.js`，解锁后按记录 ID 合并。

## 一次性配置

打开 `setup-update-key.html`，输入原有访问密码并生成配置。页面会验证已有加密增量、生成 RSA-OAEP 3072 位公私钥，并用 PBKDF2-SHA256 与 AES-256-GCM 在浏览器内加密私钥，回验后显示配置。

将生成的配置作为 `window.medicalRecordUpdateKey = <JSON>;` 追加到 `data/encrypted-updates.js`。保留全部原有加密增量；若已有配置，不要重新生成或替换。任何时候均不应提交明文访问密码、私钥或明文病历。

## 日常更新

已完成一次性配置后，只需要将新增病历整理成 `{"records":[...]}` 格式的本地 JSON，并运行以下命令。新文件完整保留旧增量并追加采用随机 AES-256-GCM 数据密钥、RSA-OAEP 公钥封装的加密增量。

```bash
node tools/encrypt-public-update.mjs update.json data/encrypted-updates.js /tmp/encrypted-updates-new.js
```

检查输出后，用它替换仓库中的 `data/encrypted-updates.js`，只提交加密文件并核对发布。不要提交输入 JSON。原有版本 1 加密增量继续兼容。
