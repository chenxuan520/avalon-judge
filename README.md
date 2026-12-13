# 阿瓦隆服务端审判程序（Avalon Judge）

基于 **Cloudflare Workers + Durable Objects** 实现的阿瓦隆（The Resistance: Avalon）服务端裁判程序与轻量 Web 客户端。

- **在线地址**：https://avalon.011203.xyz
- **备用地址**：https://avalon-judge.011203.workers.dev
- **接口文档**：https://avalon.011203.xyz/api/docs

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

```bash
npm install
npm run typecheck
npm test
npm run dev
```

部署与线上全流程冒烟测试：

```bash
npm run deploy
npm run smoke:prod
```
