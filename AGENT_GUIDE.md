# 《三角洲行动》战绩追踪工具 — 跨端 Agent 维护与排查手册

本仓库采用 **GitHub 云端单一真相源 + GitHub Pages 纯静态部署** 架构：网页端通过内置 GitHub PAT 实时自动拉取并写回 `data/records.json`；任何新开的 Agent 对话在修改代码、扩充图鉴或排查数据时，必须先阅读本手册并遵循以下规范。

---

## 1. 项目概览与文件地图

- **本地工作区**：`/Users/jiangjinmiao/Desktop/jjm/三角洲工具`
- **GitHub 仓库**：`https://github.com/jjm-mjj/delta-loot-sync.git`（分支 `main`）
- **线上页面**：`https://jjm-mjj.github.io/delta-loot-sync/`（推送至 `main` 后约 30～60 秒自动部署生效）
- **核心文件**：
  - `index.html`：主页面与右侧录入抽屉、通用弹窗容器。
  - `css/styles.css`：深色战术风格样式与移动端响应式适配。
  - `js/store.js`：状态管理、GitHub 云端读写、周/日/生涯统计、藏品自动排序与拖拽排位。
  - `js/app.js`：三大视图（周报总览 / 每日记录 / 生涯图鉴）、录入抽屉、战报预览弹窗与交互。
  - `js/poster.js`：2× 高清 Canvas 周报长图渲染（支持完整版 / 大红与房卡精选）与下载。
  - `data/catalog.json`：全量藏品与房卡图鉴（含 `id`/`name`/`grade`/`category`/`price`/`size`/`pinyin`/`source`/`desc`/`pic`）。
  - `data/records.json`：按天记录的战报、单局流水、自定义排位 `customSortRank` 与顶层 `dataVersion`。
  - `data/price_meta.json` & `scripts/sync_prices.py`：每日 GitHub Actions 自动价格同步元数据与脚本。
- **代码风格红线**：JS 遵循 StandardJS（单引号、无分号、函数括号前空格 `function () {}`、2 空格缩进）；除非明确要求，不改动无关代码格式。

---

## 2. Git 同步与本机网络/代理避坑（必看）

1. **任何修改前必须先拉取远端**：用户在网页端随时可能通过 PAT 自动提交 `data/records.json`，GitHub Actions 也会定时更新 `data/catalog.json` 与 `data/price_meta.json`，严禁基于旧本地副本硬改。
2. **本机 macOS 代理与 LibreSSL 参数**：
   - 本机 HTTP/HTTPS 代理为 `http://127.0.0.1:23333`，且 `osxkeychain` 已保存 `jjm-mjj` 的 GitHub PAT。
   - 所有 `git pull` / `git push` 必须携带代理与 `HTTP/1.1` 参数，避免 macOS LibreSSL 报 `SSL_ERROR_SYSCALL`：
   ```bash
   GIT_TERMINAL_PROMPT=0 git -C /Users/jiangjinmiao/Desktop/jjm/三角洲工具 \
     -c http.proxy="http://127.0.0.1:23333" \
     -c https.proxy="http://127.0.0.1:23333" \
     -c http.version=HTTP/1.1 pull --rebase origin main
   ```
   ```bash
   GIT_TERMINAL_PROMPT=0 git -C /Users/jiangjinmiao/Desktop/jjm/三角洲工具 \
     -c http.proxy="http://127.0.0.1:23333" \
     -c https.proxy="http://127.0.0.1:23333" \
     -c http.version=HTTP/1.1 push origin main
   ```
   - 注意：`git pull`、`git push` 与下载外链图片等网络命令在沙箱拦截回环/外网时，仅单独对那一条网络命令申请放行；本地 Python 处理、Node 校验、`git add/commit` 保持在沙箱内执行。

---

## 3. 图鉴查漏与官方素材图排查链路（高频任务）

当用户发来物品截图或名称，要求检查图鉴是否缺失、换新图或扩充图鉴时，按以下 4 步闭环执行：

1. **先查本地 `data/catalog.json`**：按名称、关键词与拼音检索，确认是真缺失、旧图需要替换，还是图鉴原本已有（如 `高速磁盘阵列`、`试制聚变供能单元` 原已收录）。
2. **检索官方 11 位物品 ID 与属性**：
   - 优先使用 `search_web` 定向查 `orzice.com`、`shushu.fan`、`tacforcehub.com`：
     - 关键词模板：`"<物品全称>" png OR playerhub OR "15080050" OR "1520" OR "1406"`
   - 市场参考价可查用户截图上的成交价，或拉取开源价库 `https://raw.githubusercontent.com/orzice/DeltaForcePrice/master/price.json`。
   - **已知官方 ID 号段规律**：
     - 常规收集品/大红/大金：`15080050xxx`（如 `15080050120` 雷斯的留声机、`15080050143` 三角蚌小珍珠、`15080050150/151` 潮汐监狱地图-3/4、`15080050161` 脑机实验数据 U 盘、`15080050166` 印象派名画、`15080050191` A作战计划书、`15080050242` 金色起舞的女郎挂饰）
     - 电子/工具/资料等：`15030050xxx`、`15060080xxx`、`15070040xxx`
     - 阿萨拉扑克牌系列：`15209500053`（小王·金）、`15209500054`（大王·红）、`15209500055`（牌盒·红）
     - 6 级红品质维修箱：`14060000003`（高级头盔维修组合）、`14060000004`（高级护甲维修组合）
     - 若多个不同品阶条目共用同一张官方 PNG（如金色 `Relink2.0脑机实验数据` 与红色 `Alpha脑机实验数据-渡鸦` 共用 `15080050161.png`），可用 `ext_*` 作为 `id` 防冲突。
3. **实测官方 PNG 并肉眼核验（严禁盲猜 ID）**：
   - 官方透明底高清图模板：`https://playerhub.df.qq.com/playerhub/60004/object/<ID>.png`
   - 下载到 `/tmp/df_icons/<ID>.png` 确认 HTTP `200 OK`，并**用图片查看工具肉眼核验**图标外观与横竖尺寸（如 `1x2` vs `2x1`），确认无误后再写入。
4. **写入与校验 `data/catalog.json`**：
   - 追加条目后按 `(-int(grade), -int(price))` 排序，以 `ensure_ascii=False, indent=2` 写回（保留末尾换行）；
   - 断言 JSON 可解析、无重复 `id`、总条目数 `+N`、新条目字段完整。

---

## 4. 网页端无图自定义物品（`custom_*`）排查与转正链路

用户在网页端遇到图鉴未收录的物品时，会使用「新增自定义物品」，在 `data/records.json` 中产生 `id: "custom_..."`、`pic: ""`、`size: "1x1"` 的临时条目。排查与转正流程：

1. 先 `git pull --rebase origin main` 获取最新 `data/records.json`。
2. 用 Python 扫描所有 `dailyRecords` 与 `customItems`，找出 `pic` 为空或 `itemId` 以 `custom_` 开头的条目，以及 `customItems` 中残留的重复未使用条目。
3. **先罗列识别结果给用户确认**（名称、品阶、真实格子、对应官方 ID）。
4. 用户确认后执行迁移：
   - 向 `data/catalog.json` 补齐对应正式图鉴（已验证 200 OK 高清图 + 真实 `size`）；
   - 遍历 `records.json` 中所有 `dailyRecords[*].items`、`matches[*].items`、`customSortRank`、`priceOverrides`，将旧 `custom_*` ID 映射替换为正式 ID（同日重复项合并累加 `count`，确保当日总件数前后严格一致）；
   - 从 `records.customItems` 中清理已转正与冗余的条目；
   - 递增顶层 `dataVersion`（`+1`）并更新 `updatedAt` 为当前 UTC ISO 时间，确保网页端自动拉取覆盖旧本地缓存；
   - 用 Node 加载 `js/store.js` + `data/catalog.json` + `data/records.json` 实测校验全库无图条目数为 `0`、目标日总件数不变。

---

## 5. 藏品收录红线与排序规则

### 收录与过滤红线
1. **普通收集品**：仅记录 **大金及以上（`grade >= 5`）**；紫（4）及以下杂物不记。
2. **房卡 / 密钥藏品（`category` 为 `钥匙房卡` 或 `密钥藏品`）**：**紫色及以上（`grade >= 4`）均计入**。
3. **特例备忘**：
   - 阿萨拉牌仅计入 **小王（5）**、**大王（6）**、**牌盒（6）**，其余花色牌面均为金色以下不记。
   - `15040010014`（`水烟壶` / `阿萨拉风情水壶`）为紫色（4 级），非大金，不记。
   - `15080050004` 显示名称保持为 `勋章`。
   - 6 级红品质维修箱（`高级护甲维修组合 14060000004`、`高级头盔维修组合 14060000003`）视为高价值大红道具可收录；其余普通枪械、护甲、配件、子弹与低级耗材一律不记。
4. **单局指纹去重**：`YYYY-MM-DD|HH:MM|地图-难度|行动收获整数`，合入单局数据时按 `fingerprint` 去重，无大金空局仍保留在 `matches` 中（`items: []`）。

### 统一展示排序权重（`js/store.js` `getBaseSortWeight`）
1. **第 1 梯队 — 房卡置顶**：红卡 `86000` > 金卡 `85000` > 紫卡 `84000` > 其他房卡 `80000 + grade * 100`。
2. **第 2 梯队及以下 — 品级 × 10000 + 格子尺寸权重**：
   - 品级：炫彩（7）> 大红（6）> 大金（5）> 紫（4）及以下。
   - 格子权重 `getItemSizeScore`：**`3x3` 核心大件 `2000`（专门高于一般 12 格）** > `12格 (1200)` > `8格 (800)` > `6格 (600)` > `4格 (400)` > `3格 (300)` > `2格 (200)` > `1格 (100)`。
3. **平局决胜**：有效显示估值 > 图鉴内置参考价 `item.price` > 数量 > 中文名称。
4. **手动微调与格式化**：支持拖拽卡片微调（存入 `records.customSortRank` 并同步云端），同时提供「一键按规则重排」清空手工偏移恢复标准顺位。

---

## 6. 当前已上线核心功能速查

- **周报总览**：Hero 收益卡 + 4 格统计（本周对局 / 带出总件数 / 去重种类 / 大红件数或估值）+ 7 日节奏条（含每日局数与件数）+ 完整藏品墙（自动排序 + 拖拽微调 + 一键重排）+ 资产周历。
- **每日记录**：左侧列表（含局数）+ 右侧 4 列 KPI（带出 / 亏损 / 净收益 / 当日对局数与快捷补填）+ 当日藏品汇总 / 单局出货流水双 Tab；录入抽屉已将「当日对局数」提至主表单。
- **生涯图鉴**：4 张高价值 KPI（生涯累计净收益 / 单周巅峰收益 / 生涯大红与房卡 / 大红图鉴收集度）+ 每周净收益走势 SVG + **出货频次 TOP 8（默认大红 / 房卡 / 总榜，不含大金）** + 全量图鉴库。
- **导出战报**：点击弹出宽屏高清预览弹窗，支持「完整藏品 / 仅大红与房卡」切换、原尺寸缩放、一键复制图片与保存 PNG（手机端支持长按保存）。
