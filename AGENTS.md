# AGENTS.md —— 阿瓦隆服务端审判台开发、审查与双平台部署指南

本文件面向在本仓库协作的开发者与 AI Coding Agents，规定核心产品不变量、目录职责、**较大改动的独立代码审查制度**、双平台避坑铁律以及完整的本地开发/测试/部署流程。

---

## 1. 项目定位与核心红线

1. **纯 HTTP JSON REST 短连接**：严禁引入 WebSocket、SSE 或长轮询。所有客户端通过普通短连接 HTTP 请求读写状态，API 响应统一附带 `CORS *` 与 `Cache-Control: no-store`。
2. **零鉴权直连**：不需要注册、登录或 Token，通过请求体或查询参数中的 `player` 昵称标识玩家身份；公共状态视图绝不能泄露未亮牌阶段的角色、夜间视野与个人任务出票。
3. **双平台同构部署**：
   - **国内主节点（EdgeOne Makers Free）**：`https://avalon.androidftp.top`（Node.js 20 Cloud Functions + `@edgeone/pages-blob`）
   - **海外 / CF 节点（Cloudflare Workers + Durable Objects）**：`https://avalon.011203.xyz`（备用 `https://avalon-judge.011203.workers.dev`）
4. **标准 5–10 人阿瓦隆规则红线**（见 `src/avalon.ts`）：
   - 每轮出队人数严格按 5–10 人官方表校验；**7 人及以上第 4 轮任务需 2 张失败票才判定失败**。
   - 组队公投需严格过半赞成（平票算否决），连续 5 次流局坏人直接获胜。
   - 好人只能投任务成功（投失败返回 `400 GOOD_MUST_SUCCEED`）；支持湖中女神（第 2/3/4 轮后查验且不可回查曾持有者）与刺客刺杀（禁止刺杀已知非奥伯伦的坏人队友，保留奥伯伦可选性）。
   - 支持彻底删房（`DELETE /api/rooms/:roomId` 与 `POST /api/rooms/:roomId/delete`）及 24 小时 TTL 自动清理。

---

## 2. 目录与模块职责

| 路径 | 职责说明 |
| --- | --- |
| `src/avalon.ts` | 纯 TypeScript 阿瓦隆规则引擎、状态机与公开/私人/裁判视图构造（零平台依赖） |
| `src/http-shared.ts` | Cloudflare Workers 与 EdgeOne 共用的 HTTP 解析、错误映射、文档生成（`buildDocsPayload`）与 `applyRoomAction` 分发 |
| `src/index.ts` | Cloudflare Workers + SQLite Durable Objects（`AvalonRoom`、`RoomRegistry`）入口 |
| `src/edgeone-handler.ts` | EdgeOne Makers Node.js Cloud Functions（`onRequest`）适配器与 Blob 并发合并存储逻辑 |
| `cloud-functions/api/[[default]].js` | `esbuild` 从 `src/edgeone-handler.ts` 打出的 EdgeOne 运行时产物（**改动任何后端 `.ts` 后必须执行 `npm run build:edgeone` 并同步提交**） |
| `public/` | 零构建中文前端（`index.html`、`style.css`、`app.js`、`favicon.svg`、`favicon.ico` 及 `roles/*.webp` 9 张 384×384 角色图） |
| `test/avalon.test.ts` | 阿瓦隆规则引擎与状态机单元测试 |
| `test/edgeone-handler.test.ts` | EdgeOne 处理器、Mock Blob（含 `decodeURIComponent` 陷阱复现）、并发竞态与安全防伪造单元测试 |
| `scripts/smoke-production.mjs` | 线上全流程端到端冒烟测试脚本（含全部 9 张 WebP 与完整一局对局及清理） |
| `.github/workflows/ci-deploy.yml` | GitHub Actions 自动校验与推送 `main` 自动双端部署（Cloudflare Workers + EdgeOne Makers） |
| `edgeone.json` / `wrangler.jsonc` | EdgeOne Makers 与 Cloudflare Workers 部署配置 |

---

## 3. 代码审查与测试规范（强制执行）

### 3.1 较大改动必须开启独立 Reviewer 子代理

凡涉及以下任一范围的改动，**在部署上线或 `git push` 前，必须单独启动只读 `research` / Reviewer 子代理进行独立代码审查**：

1. 修改核心规则引擎（`src/avalon.ts`）或公共 API 协议（`src/http-shared.ts`）。
2. 修改存储、锁、序列化或请求路由逻辑（`src/edgeone-handler.ts`、`src/index.ts`）。
3. 调整构建/部署/缓存/路由配置（`edgeone.json`、`wrangler.jsonc`、`package.json`）。
4. 重构或新增关键前端交互流程（`public/app.js`、`public/index.html`）。

### 3.2 子代理默认模型与审查重点

- **默认模型**：未明确指定其他模型时，所有审查与测试子代理默认使用 **`flash`** 模型（如 `Model: "flash"`）。
- **Reviewer 必查清单**：
  - **并发竞态与过期覆盖**：是否存在跨请求交错写回、删房后复活、同房号重建覆盖、失序覆盖（例如 `hydrateVotes` 写前重查、Durable Object 串行化）。
  - **双平台一致性**：路由匹配、`404`/`400`/`405`/`409` 错误码与优先级、`HEAD`/`OPTIONS`/CORS 头是否在 EdgeOne 与 Cloudflare 两端保持对齐。
  - **边界输入**：特殊玩家昵称（含 `%`、`%20`、`/`、Unicode）、非法 `roomId`、空/非对象/损坏 JSON、Blob 损坏或缺失时是否优雅降级而不拖垮全局列表。
  - **安全与敏感信息**：是否误信客户端 `X-Forwarded-Host`/`Origin`/`Referer` 导致文档或链接伪造；`500` 响应是否脱敏（不泄露内部存储域名/COS 细节）；公开仓库内严禁出现 Token、AK/SK、账号 ID 或个人本机绝对路径。
- **修复门禁**：Reviewer 报告的 **P0 / P1** 问题以及可明确修复的 **P2** 缺陷，**必须在发布与提交前修复完毕，并在 `test/` 中补充对应的回归单元测试**。

### 3.3 真机 E2E 与环境清理

- 关键前端改动或发版前，建议使用 **`flash`** 子代理配合 **`chrome-devtools` MCP** 直接访问线上地址完成一局真实操作测试（含建房、补齐、配置湖中女神、身份卡切换、投票、任务、裁判视角、刺杀、重开与删房），核对 **0 条控制台报错** 与 **0 个异常 4xx/5xx 请求**。
- 所有本地脚本或线上 `smoke:prod` / MCP 测试创建的临时房间**必须在测试结束（含 `finally` 块）彻底删除**，收尾确认 `GET /api/rooms` 返回 `{"ok":true,"rooms":[]}`，不留脏数据。

---

## 4. 双平台开发避坑铁律

### 4.1 EdgeOne Makers + `@edgeone/pages-blob`

1. **强一致读取铁律**：实例化 Store 时必须始终写 `getStore({ name: 'avalon-judge', consistency: 'strong' })`；禁止使用裸字符串 `getStore('avalon-judge')`（默认 `eventual` 会导致写入后立即可见性丢失）。
2. **`onlyIfNew` 不受底层支持**：`@edgeone/pages-blob` 的 `SetOptions.onlyIfNew` 在类型声明中已标注 `@deprecated Not supported`（底层 COS 路由不会阻止覆盖），**严禁依赖 `onlyIfNew` 实现分布式锁或防重创建**。当前采用「同实例 `runRoomSerialized` 串行队列 + 多玩家 `/vote` 与 `/quest` 写入独立选票文件 `votes/<roomId>/<epoch>/<player-hex>.json` + `hydrateVotes` 无条件写前重查主房间版本」保证并发投票不丢票、不复活已删房间、不覆盖同号重建房间。
3. **选票 Key 严禁直接拼接 `encodeURIComponent`**：`@edgeone/pages-blob` 内部发送 PUT 请求前会对 key 执行解码，导致含 `%`（如 `100%`、`A%20B`）或 `/` 的玩家昵称被二次解码并在 `list()` 时丢失。必须通过 `encodePlayerKey` / `decodePlayerKey` 使用纯小写 UTF-8 十六进制编码。
4. **安全读 JSON 与限并发**：读 Blob 必须使用 `{ type: 'text' }` + `readJsonBlob`（带 `try/catch JSON.parse` 与运行时字段校验），防止单条损坏 Blob 导致 `GET /api/rooms` 或房间接口全局 500；批量读/清理使用 `mapWithConcurrency` 限制并发数。
5. **运行时与网关差异**：
   - 不要写 `Response.json()`，统一用共享的 `jsonResponse()`；`src/` 下源码不要直接依赖 Node 专属全局（如 `Buffer`、`process`），确保通过 `tsconfig.json`（含 `@cloudflare/workers-types`）类型检查。
   - EdgeOne SCF 网关会重写 `Host` 为内部域名；`resolvePublicOrigin` 仅采信校验过的 `PUBLIC_ORIGIN`、官方 `eo-pages-host` 与非内部网关的 `url.host`，严禁信任可被客户端伪造的 `X-Forwarded-Host` / `Origin` / `Referer`。
6. **`edgeone.json` 与配额规范**：
   - 使用 EdgeOne CLI v1.7.8+ 新字段 `cloudFunctions.maxDuration` 与 `cloudFunctions.regions.mainland`（勿用已废弃的 `mainlandRegions`），改后必跑 `edgeone validate`。
   - 若需展示临时 `.edgeone.cool` 预览地址，**严禁截断 `?eo_token=...&eo_time=...` 查询参数**（截断后会 401）。
   - 本项目固定使用 EdgeOne **Free 免费套餐**，严禁私自升级付费规格或开通后付费项。

### 4.2 Cloudflare Workers + Durable Objects

- 保持 `AvalonRoom.runSerialized` 队列与变更前 `structuredClone` 隔离，保留 `24h` `alarm()` 自动清理与 `RoomRegistry` 时间戳/版本防旧覆盖校验。
- 保持 `wrangler.jsonc` 中的 `assets.run_worker_first: ["/api/*"]` 与 SQLite DO `v1` 迁移配置，勿随意更改绑定名称。

### 4.3 安全与敏感信息红线

- 本仓库为公开仓库，**严禁在任何代码、文档或提交记录中写入明文 Token、API Key、SecretId/SecretKey、账号 ID 或本地个人目录路径**。
- `.edgeone/`、`.wrangler/`、`.env*` 必须保持在 `.gitignore` 中，提交前务必执行密钥扫描确认无误。

---

## 5. 本地开发、校验与双平台部署指南

### 5.1 本地开发

```bash
# 安装依赖
npm install

# 方式 A：Cloudflare Workers 本地调试（默认 http://127.0.0.1:8787）
npm run dev

# 方式 B：EdgeOne Makers 本地调试（默认 http://localhost:8088）
npm run build:edgeone
edgeone makers dev
```

### 5.2 本地全量校验流水线（每次修改必跑）

```bash
npm run build:edgeone
node --check "cloud-functions/api/[[default]].js"
node --check public/app.js
npm run typecheck
npm test
npx wrangler deploy --dry-run
edgeone validate
```

### 5.3 EdgeOne Makers 发布与验收（`https://avalon.androidftp.top`）

1. **检查登录态**：执行 `edgeone whoami` 确认已登录目标免费工作空间（如需重新登录或切号，务必在 `/tmp` 目录执行，避免覆盖项目 `.gitignore`）。
2. **构建、校验并部署**：
   ```bash
   npm run deploy:edgeone
   ```
   > 如首次绑定自定义子域名或调整解析，操作阿里云 DNS 前必须先查重确认无已有记录，严禁覆盖存量记录或修改主域名 NS 服务器。
3. **线上回归验收**：
   ```bash
   AVALON_BASE_URL=https://avalon.androidftp.top npm run smoke:prod
   curl -fsSI https://avalon.androidftp.top/api/health
   curl -fsS https://avalon.androidftp.top/api/docs | grep avalon.androidftp.top
   curl -fsS https://avalon.androidftp.top/api/rooms
   ```
   确认冒烟测试输出 `ALL PRODUCTION SMOKE CHECKS PASSED!`，且 `/api/rooms` 为 `{"ok":true,"rooms":[]}`。

### 5.4 Cloudflare Workers 发布与验收（`https://avalon.011203.xyz`）

1. 确保当前 Shell 已注入 `CLOUDFLARE_API_TOKEN` 或已完成 `wrangler login`。
2. **部署并验收**：
   ```bash
   npm run deploy
   npm run smoke:prod
   curl -fsS https://avalon.011203.xyz/api/rooms
   ```
3. **双端同步原则**：若修改了共享文件（`src/avalon.ts`、`src/http-shared.ts` 或 `public/*`），应在条件允许时同步部署 EdgeOne 与 Cloudflare 两端，确保两个在线域名行为一致。

### 5.5 GitHub Actions CI/CD 自动部署

仓库已配置 [`.github/workflows/ci-deploy.yml`](.github/workflows/ci-deploy.yml)：

1. **触发机制**：
   - `pull_request`（目标 `main`）：仅执行 `verify` 校验流水线（构建 EdgeOne 产物、JS 语法检查、TypeScript 类型检查、Vitest 单元测试、`wrangler deploy --dry-run`），并发策略自动取消同分支旧 PR 检查。
   - `push` 到 `main` / `workflow_dispatch`：在 `verify` 通过后，并行触发 **`deploy-cloudflare`**（发布至 `https://avalon.011203.xyz`）与 **`deploy-edgeone`**（发布至 `https://avalon.androidftp.top`），并在部署完成后自动运行 `smoke:prod` 与 `/api/health` 验收；`main` 并发队列不取消进行中的发布，避免触发 EdgeOne 免费版单并发构建冲突。
2. **所需 GitHub Repository Secrets**（严禁明文写入仓库或打印）：
   - `CLOUDFLARE_API_TOKEN`：具有当前账户 Workers Scripts & Routes 编辑权限的 API Token。
   - `EDGEONE_API_TOKEN`：EdgeOne CLI 登录凭证对应的中国站 Pages API Token（工作流内配合 `EDGEONE_PAGES_API_REGION: china`、`EDGEONE_NON_INTERACTIVE: 1` 使用，并对部署输出中的 `eo_token=...` 做日志脱敏）。
3. **轮换 Secret**：
   ```bash
   gh secret set CLOUDFLARE_API_TOKEN
   gh secret set EDGEONE_API_TOKEN
   ```

### 5.6 Git 提交前检查

```bash
git status
# 确保 .edgeone/、.wrangler/、.env* 未被追踪，且可执行静态/函数构建产物已同步
git diff --cached -- ':!*.webp' ':!*.ico' | grep -E 'cfut_|gho_|ghp_|npm_|AKID|LTAI' || echo "Clean"
```
