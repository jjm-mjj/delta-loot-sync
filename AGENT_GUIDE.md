# 《三角洲行动》战绩追踪工具 — 跨端 Agent 数据维护规范

本仓库采用 **GitHub 云端单一真相源** 机制：网页端（GitHub Pages / 任意浏览器）通过内置 GitHub PAT 实时自动拉取并写回 `data/records.json`；Mac / Windows 端本地 Agent 修改仓库数据时必须遵守本规范，确保双端统计口径、排序权重与去重逻辑完全一致。

---

## 1. 核心数据文件

- `data/catalog.json`：全量藏品与房卡图鉴（含物品 ID、名称、品级 `grade`、分类 `category`、占地 `size`、拼音缩写、官方透明图直链 `https://playerhub.df.qq.com/playerhub/60004/object/...`）。
- `data/records.json`：按天记录的战报与单局出货流水，包含顶层 `dataVersion`（每次由本地脚本/Agent 修改后递增）。

---

## 2. 藏品收录与过滤红线

1. **普通收集品**：仅记录 **大金及以上（`grade >= 5`）**；紫（4）、蓝（3）、绿（2）、白（1）杂物一律不记。
2. **房卡 / 密钥藏品（`category` 为 `钥匙房卡` 或 `密钥藏品`）**：**紫色及以上（`grade >= 4`）均视为高价值藏品并计入**。
3. **阿萨拉牌特例**：仅 **小王（`grade: 5`）**、**大王（`grade: 6`）**、**牌盒（`grade: 6`）** 计入；其余花色牌面（如梅花A 等）均为金色以下，一律忽略。
4. **武器与耗材全部忽略**：头盔、护甲、胸挂、背包、枪械、枪械配件、子弹、医疗包、手术包、修甲套件、针剂一律不计入藏品列表。
5. **无大金空局处理**：若某局未出任何满足上述条件的藏品，仍保留该局记录在 `matches` 中，`items` 置为 `[]`。

---

## 3. 指纹去重与排序规则

- **单局唯一指纹格式**：`YYYY-MM-DD|HH:MM|地图-难度|行动收获整数`（例：`2026-11-24|16:18|航天基地-绝密|2243748`）。
  - 合入新数据时，必须按 `fingerprint` 去重，已存在的对局不重复计入。
  - 若为人工补录的多局合并条目，可设置 `isSummaryBatch: true`、`lootValue: 0`。
- **展示排序权重（房卡优先级高于普通大金）**：
  - `炫彩 (70) > 红卡 (62) > 大红 (60) > 金卡 (58) > 紫卡 (56) > 大金 (50) > 普通紫及以下 (<=40)`
  - 每一局 `matches[*].items` 与每日 `items` 汇总均按权重降序、数量降序排列；修改 `js/store.js` 时需保持 `getItemSortWeight()` 与此一致。

---

## 4. Windows / Mac 端 Agent 改数据标准流程

1. **改前必拉取**：先执行 `git pull --rebase` 获取最新云端 `data/records.json`（网页端手动微调后会自动提交到仓库，直接硬改旧本地副本会导致冲突或覆盖）。
2. **补全缺失图鉴**：若遇到 `data/catalog.json` 尚未收录的高价值藏品或紫卡，查明官方数字 ID 与 `playerhub.df.qq.com` 透明 PNG 地址后追加到 `catalog.json`，不得捏造 `itemId`。
3. **按指纹增量合入**：仅追加新 `fingerprint` 对局，重新由 `matches` 聚合计算当日 `items`（保留原财务与战绩汇总 `bringOut`/`loss`/`netProfit`/`combat` 除非明确给出更新值）。
4. **递增版本号**：每次更新 `data/records.json` 后将顶层 `dataVersion` 加 `1`。
5. **校验并推送**：运行 JSON 解析与条目存在性断言校验，确认无误后执行 `git add`、`git commit` 与 `git push`。
