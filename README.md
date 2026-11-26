# 三角洲行动 · 烽火出货周历

专治官方《每日战报》只显示 TOP6、官方《周历》只显示 TOP12 导致高价值收藏品被挤掉看漏的痛点：
- **按天记一笔，自动汇总成周报与资产周历**，每周所有带出藏品一件不漏。
- 内置 **313+ 件**《三角洲行动》收集品与房卡图鉴（支持中文及拼音首字母秒搜，如 `kfd` / `zjc` / `lshx`）。
- 支持 **一键导出高清战报长图（PNG）** 发群晒出货，纯静态架构可直接零成本部署至 **GitHub Pages**。

## 本地预览

在项目目录打开终端执行：

```bash
python3 -m http.server 8787
```

然后浏览器访问：`http://localhost:8787`

## 免费部署到 GitHub Pages（分享给好友）

1. 在 GitHub 新建一个 **Public** 仓库（例如 `delta-force-weekly`）。
2. 将本目录文件全部推送到该仓库的 `main` 分支：
   ```bash
   git init
   git add .
   git commit -m "init: delta force weekly loot tracker"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```
3. 打开仓库 **Settings → Pages → Build and deployment**，Source 选择 `Deploy from a branch`，Branch 选 `main` / `(root)` 并保存。
4. 约 1 分钟后即可获得永久免费分享链接：`https://<你的用户名>.github.io/<仓库名>/`。
5. 若想直接在网页端新增记录并同步更新分享链接，点击网页右上角 **「同步」**，填入你的 GitHub 用户名、仓库名和 PAT Token（仅保存在本机浏览器）即可一键云同步。

## 行情价格同步（支持开源底价 + Orzice 开放平台每日自动更新）

- 项目默认通过 [sync_prices.py](file:///Users/jiangjinmiao/Desktop/jjm/三角洲工具/scripts/sync_prices.py) 对接公开开源价格库 `orzice/DeltaForcePrice` 校准基础市场价，同时在网页「行情改价」弹窗中支持直接同步开源价格、按万哈夫币批量微调，并在「记一笔」中锁定当日实际单价。
- 若你拥有 **三角洲数据帝开放平台（`orzice.com/work`）** 的正式 `Token`：
  - **本地同步当日最新行情**：
    ```bash
    ORZICE_TOKEN=你的Token python3 scripts/sync_prices.py
    ```
  - **GitHub Pages 自动每日同步**：在仓库 **Settings → Secrets and variables → Actions** 中添加名为 `ORZICE_TOKEN` 的 Secret，内置工作流 `.github/workflows/sync-prices.yml` 每天北京时间 09:00 自动拉取当日最新交易行价格并提交更新。
