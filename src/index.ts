import { DurableObject } from 'cloudflare:workers';
import {
  AvalonError,
  EVIL_COUNTS,
  PHASE_LABELS,
  QUEST_TEAM_SIZES,
  ROLE_INFO,
  buildJudgeView,
  buildPublicView,
  createRoomState,
  defaultAutoRoles,
  joinPlayer,
  leavePlayer,
  proposeTeam,
  requiredFails,
  resetRoom,
  startGame,
  submitAssassinate,
  submitLadyInspect,
  submitQuestVote,
  submitTeamVote,
  summarizeRolePool,
  updateConfig,
  type GameConfig,
  type RoomState,
} from './avalon';

export interface Env {
  AVALON_ROOMS: DurableObjectNamespace<AvalonRoom>;
  ROOM_REGISTRY: DurableObjectNamespace<RoomRegistry>;
  ASSETS: Fetcher;
}

interface RoomSummary {
  roomId: string;
  version?: number;
  phase: RoomState['phase'];
  phaseLabel: string;
  playerCount: number;
  players: string[];
  host: string | null;
  goodWins: number;
  evilWins: number;
  createdAt: number;
  updatedAt: number;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_ID_PATTERN = /^[A-Z0-9_-]{2,24}$/;
const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_REGISTRY_ROOMS = 200;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

function errorResponse(err: unknown): Response {
  if (err instanceof AvalonError) {
    return jsonResponse(
      {
        ok: false,
        code: err.code,
        error: err.message,
      },
      err.status
    );
  }
  console.error('Unhandled API error:', err);
  return jsonResponse(
    {
      ok: false,
      code: 'INTERNAL_ERROR',
      error: err instanceof Error ? err.message : '服务器内部错误',
    },
    500
  );
}

function normalizeRoomId(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new AvalonError(400, 'INVALID_ROOM_ID', '房间号必须是字符串');
  }
  const normalized = raw.trim().toUpperCase();
  if (!ROOM_ID_PATTERN.test(normalized)) {
    throw new AvalonError(
      400,
      'INVALID_ROOM_ID',
      '房间号需为 2-24 位字母、数字、下划线或短横线'
    );
  }
  return normalized;
}

function decodeRoomParam(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new AvalonError(400, 'INVALID_ROOM_ID', '房间号 URL 编码无效');
  }
}

function generateRoomId(length = 5): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return out;
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (!text.trim()) {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AvalonError(400, 'INVALID_JSON', '请求体必须是合法 JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AvalonError(400, 'INVALID_JSON', '请求体必须是 JSON 对象');
  }
  return parsed as Record<string, unknown>;
}

function parseTeamVote(body: Record<string, unknown>): boolean {
  if (typeof body.approve === 'boolean') {
    return body.approve;
  }
  if (body.vote === 'approve') return true;
  if (body.vote === 'reject') return false;
  throw new AvalonError(
    400,
    'INVALID_VOTE',
    '请提供 approve (boolean) 或 vote ("approve" | "reject")'
  );
}

function parseQuestVote(body: Record<string, unknown>): boolean {
  if (typeof body.success === 'boolean') {
    return body.success;
  }
  if (body.action === 'success') return true;
  if (body.action === 'fail') return false;
  throw new AvalonError(
    400,
    'INVALID_QUEST_VOTE',
    '请提供 success (boolean) 或 action ("success" | "fail")'
  );
}

function extractConfigPatch(raw: unknown): Partial<GameConfig> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const patch: Partial<GameConfig> = {};
  if (obj.mode === 'auto' || obj.mode === 'custom') patch.mode = obj.mode;
  if (typeof obj.percival === 'boolean') patch.percival = obj.percival;
  if (typeof obj.morgana === 'boolean') patch.morgana = obj.morgana;
  if (typeof obj.mordred === 'boolean') patch.mordred = obj.mordred;
  if (typeof obj.oberon === 'boolean') patch.oberon = obj.oberon;
  if (typeof obj.ladyOfLake === 'boolean') patch.ladyOfLake = obj.ladyOfLake;
  return patch;
}

function toRoomSummary(state: RoomState): RoomSummary {
  return {
    roomId: state.roomId,
    version: state.version,
    phase: state.phase,
    phaseLabel: PHASE_LABELS[state.phase],
    playerCount: state.players.length,
    players: state.players.map((p) => p.name),
    host: state.host,
    goodWins: state.questHistory.filter((q) => q.passed).length,
    evilWins: state.questHistory.filter((q) => !q.passed).length,
    createdAt: state.createdAt,
    updatedAt: state.updatedAt,
  };
}

function buildDocsPayload(origin: string) {
  return {
    ok: true,
    service: 'avalon-judge',
    title: '阿瓦隆服务端审判程序 HTTP API 文档',
    baseUrl: origin,
    transport: 'Pure HTTP JSON REST (无长连接 / 无 WebSocket / 无 SSE)',
    auth: '无需鉴权（通过请求体或查询参数中的 player 昵称标识身份）',
    endpoints: [
      { method: 'GET', path: '/api/health', desc: '服务健康检查' },
      { method: 'GET', path: '/api/docs', desc: '获取本接口与规则说明' },
      { method: 'GET', path: '/api/rooms', desc: '获取最近活跃房间列表（自动清理超过 24 小时房间）' },
      {
        method: 'POST',
        path: '/api/rooms',
        body: { roomId: '可选自定义房间号', host: '可选房主昵称', config: '可选配置对象' },
        desc: '创建阿瓦隆房间',
      },
      {
        method: 'GET',
        path: '/api/rooms/:roomId/state?player=昵称',
        desc: '拉取房间公开状态；若传 player 且已开局，额外返回该玩家的私人角色与夜间视野',
      },
      {
        method: 'GET',
        path: '/api/rooms/:roomId/judge',
        desc: '裁判上帝视角（返回全场身份、实时投票与历史任务出票详情）',
      },
      { method: 'POST', path: '/api/rooms/:roomId/join', body: { player: '昵称' }, desc: '加入房间（5-10人）' },
      { method: 'POST', path: '/api/rooms/:roomId/leave', body: { player: '昵称' }, desc: '离开房间（仅等待阶段）' },
      {
        method: 'POST',
        path: '/api/rooms/:roomId/config',
        body: { mode: 'auto|custom', percival: true, morgana: true, mordred: false, oberon: false, ladyOfLake: false },
        desc: '修改对局角色与湖中女神配置（仅等待阶段）',
      },
      {
        method: 'POST',
        path: '/api/rooms/:roomId/start',
        body: { seed: '可选随机种子', shuffleSeats: false, player: '可选视角玩家' },
        desc: '发牌并开始游戏（需 5-10 名玩家）',
      },
      {
        method: 'POST',
        path: '/api/rooms/:roomId/propose',
        body: { player: '队长昵称', team: ['玩家A', '玩家B'] },
        desc: '队长提名本轮出队名单',
      },
      {
        method: 'POST',
        path: '/api/rooms/:roomId/vote',
        body: { player: '昵称', approve: true },
        desc: '全员投票是否同意出队（支持 approve: boolean 或 vote: "approve"|"reject"）',
      },
      {
        method: 'POST',
        path: '/api/rooms/:roomId/quest',
        body: { player: '出队玩家昵称', success: true },
        desc: '出队成员秘密执行任务（支持 success: boolean 或 action: "success"|"fail"，好人只能投成功）',
      },
      {
        method: 'POST',
        path: '/api/rooms/:roomId/lady',
        body: { player: '持有者昵称', target: '被查验玩家昵称' },
        desc: '湖中女神查验阵营（第 2/3/4 轮任务后触发，若启用）',
      },
      {
        method: 'POST',
        path: '/api/rooms/:roomId/assassinate',
        body: { player: '刺客昵称', target: '目标玩家昵称' },
        desc: '好人 3 胜后，刺客选择一名玩家刺杀梅林',
      },
      { method: 'POST', path: '/api/rooms/:roomId/reset', desc: '重置房间至等待阶段（保留玩家与配置）' },
      {
        method: 'DELETE',
        path: '/api/rooms/:roomId',
        desc: '彻底删除房间及其状态（同时支持 POST /api/rooms/:roomId/delete）',
      },
    ],
    rulesSummary: {
      playerRange: '5-10 人',
      teamSizes: QUEST_TEAM_SIZES,
      quest4Requires2FailsFromPlayers: 7,
      maxConsecutiveRejections: 5,
      autoRolePresets: Object.fromEntries(
        [5, 6, 7, 8, 9, 10].map((n) => {
          const evilCount = EVIL_COUNTS[n];
          return [
            String(n),
            {
              goodCount: n - evilCount,
              evilCount,
              teamSizes: QUEST_TEAM_SIZES[n],
              quest4RequiredFails: requiredFails(n, 4),
              roles: summarizeRolePool(defaultAutoRoles(n)),
            },
          ];
        })
      ),
      customModeRule:
        '自定义模式必含「梅林」与「刺客」，可按好人/坏人人数上限增减派西维尔、莫甘娜、莫德雷德、奥伯伦，其余空位自动由「亚瑟的忠臣」与「莫德雷德的爪牙」补齐。',
      roles: Object.values(ROLE_INFO),
      flowSummary: [
        '1. 入座与配牌：5-10 人入座后开局，使用加密随机数洗牌发角色并随机首任队长（若启用湖中女神，初始持有者为首任队长右侧玩家，即座位号 -1）。',
        '2. 夜间视野：梅林见除莫德雷德外全部坏人；派西维尔见梅林与莫甘娜候选；坏人除奥伯伦外互认；忠臣与奥伯伦无视野。',
        '3. 队长组队（team_select）与全员公投（team_vote）：严格过半赞成方可通过发车（平票算否决）；同一轮连续 5 次流局坏人直接获胜。',
        '4. 秘密执行任务（quest_vote）：好人只能投任务成功；7 人及以上第 4 轮需 2 张失败才判定任务失败，其余轮次 1 失败即失败。',
        '5. 湖中女神（lady_inspect，若开启）：第 2/3/4 轮任务结束后，持有者可查验一名未曾持有过女神的玩家阵营并将女神移交给他。',
        '6. 刺客刺杀（assassinate）：好人率先完成 3 次任务后，刺客选择一名玩家刺杀；刺中梅林则坏人逆转获胜，否则好人获胜。',
      ],
    },
  };
}

export class RoomRegistry extends DurableObject<Env> {
  private rooms: Record<string, RoomSummary> | null = null;

  private async loadRooms(): Promise<Record<string, RoomSummary>> {
    if (!this.rooms) {
      const stored = await this.ctx.storage.get<Record<string, RoomSummary>>('rooms');
      this.rooms = stored ?? {};
    }
    return this.rooms;
  }

  private pruneAndSort(rooms: Record<string, RoomSummary>, now: number): { changed: boolean; list: RoomSummary[] } {
    let changed = false;
    for (const [id, item] of Object.entries(rooms)) {
      if (now - item.updatedAt > ROOM_TTL_MS) {
        delete rooms[id];
        changed = true;
      }
    }
    const list = Object.values(rooms).sort((a, b) => b.updatedAt - a.updatedAt);
    if (list.length > MAX_REGISTRY_ROOMS) {
      for (const extra of list.slice(MAX_REGISTRY_ROOMS)) {
        delete rooms[extra.roomId];
        changed = true;
      }
      list.length = MAX_REGISTRY_ROOMS;
    }
    return { changed, list };
  }

  async fetch(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const now = Date.now();
      const rooms = await this.loadRooms();

      if (request.method === 'GET' && url.pathname === '/list') {
        const { changed, list } = this.pruneAndSort(rooms, now);
        if (changed) {
          await this.ctx.storage.put('rooms', rooms);
        }
        return jsonResponse({ ok: true, rooms: list });
      }

      if (request.method === 'POST' && url.pathname === '/upsert') {
        const summary = (await request.json()) as RoomSummary;
        const existing = rooms[summary.roomId];
        if (
          existing &&
          (existing.updatedAt > summary.updatedAt ||
            (existing.updatedAt === summary.updatedAt &&
              (existing.version ?? 0) > (summary.version ?? 0)))
        ) {
          return jsonResponse({ ok: true, ignoredStale: true });
        }
        rooms[summary.roomId] = summary;
        this.pruneAndSort(rooms, now);
        await this.ctx.storage.put('rooms', rooms);
        return jsonResponse({ ok: true });
      }

      if (request.method === 'POST' && url.pathname === '/remove') {
        const body = (await request.json()) as { roomId: string };
        delete rooms[body.roomId];
        await this.ctx.storage.put('rooms', rooms);
        return jsonResponse({ ok: true });
      }

      return jsonResponse({ ok: false, code: 'NOT_FOUND', error: 'Registry endpoint not found' }, 404);
    } catch (err) {
      return errorResponse(err);
    }
  }
}

export class AvalonRoom extends DurableObject<Env> {
  private stateCache: RoomState | undefined;
  private loaded = false;
  private opChain: Promise<void> = Promise.resolve();

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.opChain.then(fn, fn);
    this.opChain = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private async syncRegistry(action: 'upsert' | 'remove', payload: unknown): Promise<void> {
    try {
      const registry = this.env.ROOM_REGISTRY.getByName('global');
      await registry.fetch(`http://registry/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      console.error(`Registry ${action} failed:`, err);
    }
  }

  private async purgeState(roomId?: string | null): Promise<void> {
    this.stateCache = undefined;
    this.loaded = true;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    if (roomId) {
      await this.syncRegistry('remove', { roomId });
    }
  }

  private async getState(): Promise<RoomState | undefined> {
    if (!this.loaded) {
      this.stateCache = await this.ctx.storage.get<RoomState>('state');
      this.loaded = true;
    }
    if (this.stateCache && Date.now() - this.stateCache.updatedAt > ROOM_TTL_MS) {
      await this.purgeState(this.stateCache.roomId);
      return undefined;
    }
    return this.stateCache;
  }

  private async saveState(state: RoomState): Promise<void> {
    await this.ctx.storage.put('state', state);
    await this.ctx.storage.setAlarm(state.updatedAt + ROOM_TTL_MS);
    this.stateCache = state;
    this.loaded = true;
    await this.syncRegistry('upsert', toRoomSummary(state));
  }

  private async requireState(): Promise<RoomState> {
    const state = await this.getState();
    if (!state) {
      throw new AvalonError(404, 'ROOM_NOT_FOUND', '房间不存在或已过期');
    }
    return state;
  }

  async alarm(): Promise<void> {
    await this.runSerialized(async () => {
      const current = await this.getState();
      if (current && Date.now() - current.updatedAt >= ROOM_TTL_MS) {
        await this.purgeState(current.roomId);
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    return this.runSerialized(async () => {
      try {
        const url = new URL(request.url);
        const path = url.pathname;

        if (request.method === 'POST' && path === '/init') {
          const existing = await this.getState();
          if (existing) {
            throw new AvalonError(409, 'ROOM_EXISTS', `房间 ${existing.roomId} 已存在`);
          }
          const body = await readJsonBody(request);
          const roomId = normalizeRoomId(body.roomId);
          const host = typeof body.host === 'string' ? body.host : undefined;
          const config = extractConfigPatch(body.config);
          const state = createRoomState(roomId, { host, config });
          await this.saveState(state);
          return jsonResponse(
            {
              ok: true,
              roomId: state.roomId,
              state: buildPublicView(state, state.host ?? undefined),
            },
            201
          );
        }

        if (request.method === 'GET' && path === '/state') {
          const state = await this.requireState();
          const player = url.searchParams.get('player') ?? undefined;
          return jsonResponse({
            ok: true,
            state: buildPublicView(state, player),
          });
        }

        if (request.method === 'GET' && path === '/judge') {
          const state = await this.requireState();
          return jsonResponse({
            ok: true,
            state: buildJudgeView(state),
          });
        }

        if ((request.method === 'DELETE' || request.method === 'POST') && path === '/delete') {
          const existing = await this.getState();
          const targetRoomId = existing?.roomId ?? url.searchParams.get('roomId') ?? null;
          await this.purgeState(targetRoomId);
          if (!existing) {
            throw new AvalonError(404, 'ROOM_NOT_FOUND', '房间不存在或已被删除');
          }
          return jsonResponse({
            ok: true,
            deleted: true,
            roomId: existing.roomId,
          });
        }

        if (request.method !== 'POST') {
          throw new AvalonError(405, 'METHOD_NOT_ALLOWED', '不支持的 HTTP 方法');
        }

        const current = await this.requireState();
        const state = structuredClone(current);
        const body = await readJsonBody(request);

        switch (path) {
          case '/join': {
            joinPlayer(state, body.player);
            await this.saveState(state);
            return jsonResponse({
              ok: true,
              state: buildPublicView(state, typeof body.player === 'string' ? body.player : undefined),
            });
          }
          case '/leave': {
            leavePlayer(state, body.player);
            await this.saveState(state);
            return jsonResponse({
              ok: true,
              state: buildPublicView(state),
            });
          }
          case '/config': {
            const patch = extractConfigPatch(body.config ?? body) ?? {};
            updateConfig(state, patch);
            await this.saveState(state);
            return jsonResponse({
              ok: true,
              state: buildPublicView(state, typeof body.player === 'string' ? body.player : undefined),
            });
          }
          case '/start': {
            const seed = typeof body.seed === 'string' ? body.seed : undefined;
            const shuffleSeats = typeof body.shuffleSeats === 'boolean' ? body.shuffleSeats : false;
            startGame(state, { seed, shuffleSeats });
            await this.saveState(state);
            return jsonResponse({
              ok: true,
              state: buildPublicView(state, typeof body.player === 'string' ? body.player : undefined),
            });
          }
          case '/propose': {
            proposeTeam(state, body.player, body.team);
            await this.saveState(state);
            return jsonResponse({
              ok: true,
              state: buildPublicView(state, typeof body.player === 'string' ? body.player : undefined),
            });
          }
          case '/vote': {
            const approve = parseTeamVote(body);
            submitTeamVote(state, body.player, approve);
            await this.saveState(state);
            return jsonResponse({
              ok: true,
              state: buildPublicView(state, typeof body.player === 'string' ? body.player : undefined),
            });
          }
          case '/quest': {
            const success = parseQuestVote(body);
            submitQuestVote(state, body.player, success);
            await this.saveState(state);
            return jsonResponse({
              ok: true,
              state: buildPublicView(state, typeof body.player === 'string' ? body.player : undefined),
            });
          }
          case '/lady': {
            submitLadyInspect(state, body.player, body.target);
            await this.saveState(state);
            return jsonResponse({
              ok: true,
              state: buildPublicView(state, typeof body.player === 'string' ? body.player : undefined),
            });
          }
          case '/assassinate': {
            submitAssassinate(state, body.player, body.target);
            await this.saveState(state);
            return jsonResponse({
              ok: true,
              state: buildPublicView(state, typeof body.player === 'string' ? body.player : undefined),
            });
          }
          case '/reset': {
            resetRoom(state);
            await this.saveState(state);
            return jsonResponse({
              ok: true,
              state: buildPublicView(state, typeof body.player === 'string' ? body.player : undefined),
            });
          }
          default:
            return jsonResponse({ ok: false, code: 'NOT_FOUND', error: 'API 路径不存在' }, 404);
        }
      } catch (err) {
        return errorResponse(err);
      }
    });
  }
}

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    const path = url.pathname;

    if (request.method === 'GET' && path === '/api/health') {
      return jsonResponse({
        ok: true,
        service: 'avalon-judge',
        timestamp: Date.now(),
        noLongConnections: true,
        authRequired: false,
      });
    }

    if (request.method === 'GET' && path === '/api/docs') {
      return jsonResponse(buildDocsPayload(url.origin));
    }

    if (request.method === 'GET' && path === '/api/rooms') {
      const registry = env.ROOM_REGISTRY.getByName('global');
      return await registry.fetch('http://registry/list');
    }

    if (request.method === 'POST' && path === '/api/rooms') {
      const body = await readJsonBody(request);
      const customRoomId = body.roomId !== undefined && body.roomId !== '' ? normalizeRoomId(body.roomId) : null;

      if (customRoomId) {
        const stub = env.AVALON_ROOMS.getByName(customRoomId);
        return await stub.fetch('http://room/init', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...body, roomId: customRoomId }),
        });
      }

      for (let attempt = 0; attempt < 6; attempt++) {
        const candidate = generateRoomId(5);
        const stub = env.AVALON_ROOMS.getByName(candidate);
        const res = await stub.fetch('http://room/init', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...body, roomId: candidate }),
        });
        if (res.status !== 409) {
          return res;
        }
      }
      throw new AvalonError(503, 'ROOM_ALLOCATION_FAILED', '生成随机房间号失败，请重试');
    }

    const deleteRoomMatch = /^\/api\/rooms\/([^/]+)$/.exec(path);
    if (request.method === 'DELETE' && deleteRoomMatch) {
      const roomId = normalizeRoomId(decodeRoomParam(deleteRoomMatch[1]));
      const stub = env.AVALON_ROOMS.getByName(roomId);
      return await stub.fetch(`http://room/delete?roomId=${encodeURIComponent(roomId)}`, {
        method: 'DELETE',
      });
    }

    const roomMatch = /^\/api\/rooms\/([^/]+)\/(state|judge|join|leave|config|start|propose|vote|quest|lady|assassinate|reset|delete)$/.exec(
      path
    );
    if (roomMatch) {
      const roomId = normalizeRoomId(decodeRoomParam(roomMatch[1]));
      const action = roomMatch[2];
      const stub = env.AVALON_ROOMS.getByName(roomId);
      const forwardUrl = new URL(`http://room/${action}`);
      forwardUrl.search = url.search;
      if (action === 'delete') {
        forwardUrl.searchParams.set('roomId', roomId);
      }
      return await stub.fetch(forwardUrl.toString(), {
        method: request.method,
        headers: request.headers,
        body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      });
    }

    return jsonResponse({ ok: false, code: 'NOT_FOUND', error: 'API 路径不存在' }, 404);
  } catch (err) {
    return errorResponse(err);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/favicon.ico') {
      return new Response(null, {
        status: 204,
        headers: { 'Cache-Control': 'public, max-age=86400' },
      });
    }
    if (url.pathname.startsWith('/api/')) {
      return handleApi(request, env, url);
    }
    return env.ASSETS.fetch(request);
  },
};
