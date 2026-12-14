# 阿瓦隆服务端审判程序（Avalon Judge）

基于 **Cloudflare Workers + Durable Objects** 与 **EdgeOne Makers（Node.js Cloud Functions + Blob 存储）** 双平台实现的阿瓦隆（The Resistance: Avalon）服务端裁判程序与轻量 Web 客户端。

- **国内直连地址（EdgeOne Makers）**：https://avalon.androidftp.top
- **海外 / CF 节点地址**：https://avalon.011203.xyz （备用：https://avalon-judge.011203.workers.dev）
- **接口文档**：https://avalon.androidftp.top/api/docs （或 https://avalon.011203.xyz/api/docs ）

## 特性概览

- **纯 HTTP JSON REST 短连接**：不使用 WebSocket、SSE 或长轮询，任意 HTTP 客户端发请求即可连上；前端仅使用普通 `fetch` 按需/定时拉取状态。
- **零鉴权直接开局**：无需注册、登录或 Token，全接口开启 `CORS *`，通过请求中的 `player` 昵称标识身份。
- **完整阿瓦隆规则与服务端严格裁决**：
  - 支持 **5–10 人**标准局人数与每轮出队规模（7 人及以上第 4 轮任务需 2 败失败）。
  - 支持**经典自动板子**与**自定义角色**（梅林、派西维尔、忠臣、刺客、莫甘娜、莫德雷德、奥伯伦、爪牙）及**湖中女神**（第 2/3/4 轮后查验且不可回查）。
  - **发车选人与投票**：仅队长可提名，人数与去重强校验；全员投票齐后自动裁决，平票算否决，连续 5 次流局坏人直接获胜。
  - **秘密执行任务与保密隔离**：好人阵营强制只能投成功（投失败返回 `400 GOOD_MUST_SUCCEED`）；公共视图按座位序计算夜间视野并隐藏个人任务出票；另提供 `/api/rooms/:roomId/judge` 裁判上帝视角。
  - **刺客刺杀与重开**：好人 3 胜后进入刺杀梅林阶段，终局后可一键重置并保留玩家与配置。

## HTTP API 速览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/health` | 健康检查 |
| `GET` | `/api/docs` | 获取 JSON 接口文档与规则说明 |
| `GET` | `/api/rooms` | 列出最近活跃房间（自动清理超过 24 小时房间） |
| `POST` | `/api/rooms` | 创建房间（可选 `roomId`、`host`、`config`） |
| `GET` | `/api/rooms/:roomId/state?player=昵称` | 获取房间公开状态与指定玩家的私人视野 |
| `GET` | `/api/rooms/:roomId/judge` | 裁判上帝视角（含全场底牌与任务出票真相） |
| `POST` | `/api/rooms/:roomId/join` | 加入房间（`{"player":"昵称"}`） |
| `POST` | `/api/rooms/:roomId/leave` | 离开房间（仅等待阶段） |
| `POST` | `/api/rooms/:roomId/config` | 修改角色配置与湖中女神开关 |
| `POST` | `/api/rooms/:roomId/start` | 发牌并开始游戏（需 5–10 人） |
| `POST` | `/api/rooms/:roomId/propose` | 队长提名出队名单（`{"player":"队长","team":[...]}`） |
| `POST` | `/api/rooms/:roomId/vote` | 组队投票（`{"player":"昵称","approve":true}`） |
| `POST` | `/api/rooms/:roomId/quest` | 执行任务（`{"player":"队员","success":true}`） |
| `POST` | `/api/rooms/:roomId/lady` | 湖中女神查验（`{"player":"持有者","target":"目标"}`） |
| `POST` | `/api/rooms/:roomId/assassinate` | 刺客刺杀（`{"player":"刺客","target":"目标"}`） |
| `POST` | `/api/rooms/:roomId/reset` | 重置房间至等待阶段（保留玩家与配置） |
| `DELETE` | `/api/rooms/:roomId` | 彻底删除房间及其状态（也支持 `POST /api/rooms/:roomId/delete`） |

## 角色分配规则

### 1. 默认经典配置（5–10 人）

| 人数 | 好人 : 坏人 | 默认经典板子角色 | 1–5 轮出队人数 | 第 4 轮失败条件 |
| --- | --- | --- | --- | --- |
| 5 人 | 3 : 2 | 梅林、派西维尔、忠臣 ｜ 莫甘娜、刺客 | 2 - 3 - 2 - 3 - 3 | 1 败即失败 |
| 6 人 | 4 : 2 | 梅林、派西维尔、忠臣×2 ｜ 莫甘娜、刺客 | 2 - 3 - 4 - 3 - 4 | 1 败即失败 |
| 7 人 | 4 : 3 | 梅林、派西维尔、忠臣×2 ｜ 莫甘娜、刺客、奥伯伦 | 2 - 3 - 3 - 4 - 4 | **需 2 败失败** |
| 8 人 | 5 : 3 | 梅林、派西维尔、忠臣×3 ｜ 莫甘娜、刺客、爪牙 | 3 - 4 - 4 - 5 - 5 | **需 2 败失败** |
| 9 人 | 6 : 3 | 梅林、派西维尔、忠臣×4 ｜ 莫甘娜、刺客、莫德雷德 | 3 - 4 - 4 - 5 - 5 | **需 2 败失败** |
| 10 人 | 6 : 4 | 梅林、派西维尔、忠臣×4 ｜ 莫甘娜、刺客、莫德雷德、奥伯伦 | 3 - 4 - 4 - 5 - 5 | **需 2 败失败** |

### 2. 自定义模式与发牌随机规则

- **自定义特殊角色**：必含「梅林」与「刺客」，勾选派西维尔、莫甘娜、莫德雷德、奥伯伦后，剩余好人名额由「亚瑟的忠臣」补齐，剩余坏人名额由「莫德雷德的爪牙」补齐；超出阵营人数上限时将阻止开局并报错提示。
- **随机发牌与初始顺序**：开局使用 `crypto.getRandomValues` 对角色池洗牌后分配给各座位，并随机抽取 1 位玩家作为首任队长；若开启「湖中女神」，初始持有者为首任队长右侧玩家（即 `(leaderIndex - 1 + n) % n`）。

## 8 大角色图鉴与夜间视野

| 角色 | 阵营 | 夜间可见 | 会被谁看到 | 职责说明 |
| --- | --- | --- | --- | --- |
| 梅林 | 好人 | 刺客、莫甘娜、奥伯伦、爪牙（看不到莫德雷德） | 派西维尔（与莫甘娜一同作为候选） | 掌控坏人信息、隐晦带队，同时避免暴露被刺杀 |
| 派西维尔 | 好人 | 梅林与莫甘娜（按座位排序，不区分真假） | 无 | 辨别真假梅林并保护真梅林 |
| 亚瑟的忠臣 | 好人 | 无 | 无 | 通过投票与逻辑推进正义任务成功 |
| 刺客 | 坏人 | 除奥伯伦外的坏人队友 | 梅林、除奥伯伦外的坏人队友 | 好人 3 胜后刺杀梅林，刺中即逆转获胜 |
| 莫甘娜 | 坏人 | 除奥伯伦外的坏人队友 | 梅林、派西维尔、除奥伯伦外的坏人队友 | 伪装梅林混淆派西维尔判断 |
| 莫德雷德 | 坏人 | 除奥伯伦外的坏人队友 | 除奥伯伦外的坏人队友（梅林看不到） | 免疫梅林侦查的潜伏坏人 |
| 奥伯伦 | 坏人 | 无 | 仅梅林可见（坏人队友看不到） | 与坏人队友互不知晓身份的孤立坏人 |
| 莫德雷德的爪牙 | 坏人 | 除奥伯伦外的坏人队友 | 梅林、除奥伯伦外的坏人队友 | 普通坏人角色，配合团队破坏任务 |

## 完整对局流程与胜负判定

1. **等待集结（`lobby`）**：5–10 人入座并配置板子与湖中女神开关。
2. **队长组队（`team_select`）**：当前队长选出本轮规定人数的出队名单（不可重复）。
3. **全员投票（`team_vote`）**：全员投完前隐藏个人票型；投齐后公开并裁决，**严格过半数赞成**才发车（平票算否决）。未通过则流局计数 +1 并顺延队长；**连续 5 次流局，坏人直接获胜**。
4. **执行任务（`quest_vote`）**：仅出队成员可投票，好人只能投成功；全员提交后仅公布成功/失败票数。
5. **湖中女神（`lady_inspect`，可选）**：第 2/3/4 轮任务后持有者查验 1 名未曾持有过女神的玩家阵营，随后女神移交给他。
6. **刺客刺杀（`assassinate`）与终局（`finished`）**：坏人破坏 3 次任务或连续 5 次流局则坏人胜；好人完成 3 次任务后进入刺杀阶段，刺客刺中梅林则坏人逆转获胜，刺偏则好人获胜。

### curl 快速体验

```bash
# 1. 创建房间
curl -X POST https://avalon.011203.xyz/api/rooms \
  -H "Content-Type: application/json" \
  -d '{"host":"玩家1"}'

# 2. 加入房间
curl -X POST https://avalon.011203.xyz/api/rooms/ROOM1/join \
  -H "Content-Type: application/json" \
  -d '{"player":"玩家2"}'

# 3. 查询状态与私人视野
curl "https://avalon.011203.xyz/api/rooms/ROOM1/state?player=%E7%8E%A9%E5%AE%B61"
```

## 本地开发与验证

> 协作者与 AI Agent 请先阅读 [AGENTS.md](./AGENTS.md)，了解架构红线、**较大改动的独立 Reviewer 审查制度**、双平台避坑规范及完整开发部署流程。

```bash
npm install
npm run build:edgeone
npm run typecheck
npm test
npm run dev
```

部署与线上全流程冒烟测试：

```bash
# Cloudflare Workers 部署与测试
npm run deploy
npm run smoke:prod

# EdgeOne Makers 构建、校验、部署与测试
npm run build:edgeone
edgeone validate
npm run deploy:edgeone
AVALON_BASE_URL=https://avalon.androidftp.top npm run smoke:prod
```

### CI/CD 自动部署

仓库内置 GitHub Actions 工作流 [`.github/workflows/ci-deploy.yml`](.github/workflows/ci-deploy.yml)：

- 提 PR 到 `main` 时自动运行构建、`tsc` 类型检查、Vitest 单元测试与 `wrangler` 预检。
- 推送或合入 `main` 时自动依次校验并同步发布至 **Cloudflare Workers**（`https://avalon.011203.xyz`）与 **EdgeOne Makers**（`https://avalon.androidftp.top`），随后自动跑线上全流程冒烟验证。
- 需在 GitHub 仓库 Settings → Secrets and variables → Actions 配置两个密钥：`CLOUDFLARE_API_TOKEN` 与 `EDGEONE_API_TOKEN`。
