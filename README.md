# Medical Records Management

加密病历管理网页。

- 原有病历及历史增量继续使用访问密码解锁。
- 新增病历可采用公钥加密，网页使用原有访问密码解锁私钥并读取记录。
- 非日历增量数据保存在 `data/encrypted-updates.js`，解锁后按记录 ID 合并。

## 一次性配置

打开 `setup-update-key.html`，输入原有访问密码并生成配置。页面会验证已有加密增量、生成 RSA-OAEP 3072 位公私钥，并用 PBKDF2-SHA256 与 AES-256-GCM 在浏览器内加密私钥，回验后显示配置。

将生成的配置作为 `window.medicalRecordUpdateKey = <JSON>;` 追加到 `data/encrypted-updates.js`。保留全部原有加密增量；若已有配置，不要重新生成或替换。任何时候均不应提交明文访问密码、私钥或明文病历。

## 日历更新（单独校验）

历史混合增量保持原样，独立日历以历史包认证标签锁定迁移边界，之后只追加日历密文。不要重排、替换旧包。普通病历变更不修改独立日历。不要用旧版整包工具覆盖现有数据。

1. 先在已解锁页面核对涉及日期。准备仓库外的本地 JSON：{"YYYY-MM-DD":["事项一","事项二"]}。每个日期填写当天完整清单，空数组删除当天事项；未列日期不变。疗程逐日展开。混合修改请拆分。
2. 在仓库根目录运行 `node tools/encrypt-calendar.mjs /private/path/days.json /private/path/new-calendar.json`，将输出替换 data/encrypted-calendar.json。仅提交密文，勿提交输入文件。基于最新版本写入，遇到并发修改先重新生成。
3. 发布后在授权页面核对结果，同步私有提醒清单及 main 上 data/encrypted-calendar.json 的文件 SHA。历史差异未核清前不得标为已核对。不要把提醒清单写入仓库。

## 普通病历更新

已完成一次性配置后，只需要将新增病历整理成 `{"records":[...]}` 格式的本地 JSON，并运行以下命令。新文件完整保留旧增量并追加采用随机 AES-256-GCM 数据密钥、RSA-OAEP 公钥封装的加密增量。

```bash
node tools/encrypt-public-update.mjs update.json data/encrypted-updates.js /tmp/encrypted-updates-new.js
```

检查输出后，用它替换仓库中的 `data/encrypted-updates.js`，只提交加密文件并核对发布。不要提交输入 JSON。原有版本 1 加密增量继续兼容。
