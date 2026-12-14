import {
  AvalonError,
  EVIL_COUNTS,
  PHASE_LABELS,
  QUEST_TEAM_SIZES,
  ROLE_INFO,
  defaultAutoRoles,
  joinPlayer,
  leavePlayer,
  kickPlayer,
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

export interface RoomSummary {
  roomId: string;
  version?: number;
  phase: RoomState['phase'];
  phaseLabel: string;
  playerCount: number;
  players: string[];
  host: string | null;
  hasPassword: boolean;
  goodWins: number;
  evilWins: number;
  createdAt: number;
  updatedAt: number;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_ID_PATTERN = /^[A-Z0-9_-]{2,24}$/;

export const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_REGISTRY_ROOMS = 200;

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Room-Password, X-Room-Password-Encoded',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
};

export function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

export function errorResponse(err: unknown): Response {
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
      error: '服务器内部错误',
    },
    500
  );
}

export function normalizeRoomId(raw: unknown): string {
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

export function decodeRoomParam(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new AvalonError(400, 'INVALID_ROOM_ID', '房间号 URL 编码无效');
  }
}

export function generateRoomId(length = 5): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return out;
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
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

export function parseTeamVote(body: Record<string, unknown>): boolean {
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

export function parseQuestVote(body: Record<string, unknown>): boolean {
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

export function extractConfigPatch(raw: unknown): Partial<GameConfig> | undefined {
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

export function extractRoomPassword(
  request: Request,
  url?: URL,
  body?: Record<string, unknown>
): string | null {
  if (body && typeof body.password === 'string') {
    const trimmed = body.password.replace(/[\u200B\u200C\uFEFF]/g, '').trim();
    if (trimmed) return trimmed;
  }
  const headerVal = request.headers.get('X-Room-Password');
  if (headerVal !== null) {
    let decoded = headerVal;
    if (request.headers.get('X-Room-Password-Encoded') === '1') {
      try {
        decoded = decodeURIComponent(headerVal);
      } catch {
        throw new AvalonError(400, 'INVALID_ROOM_PASSWORD', '房间密码请求头编码无效');
      }
    }
    const trimmed = decoded.replace(/[\u200B\u200C\uFEFF]/g, '').trim();
    if (trimmed) return trimmed;
  }
  const targetUrl = url ?? new URL(request.url);
  const queryVal = targetUrl.searchParams.get('password');
  if (queryVal !== null) {
    const trimmed = queryVal.replace(/[\u200B\u200C\uFEFF]/g, '').trim();
    if (trimmed) return trimmed;
  }
  return null;
}

export function assertRoomPassword(
  state: RoomState,
  request: Request,
  url?: URL,
  body?: Record<string, unknown>
): void {
  if (!state.password) {
    return;
  }
  const supplied = extractRoomPassword(request, url, body);
  if (!supplied) {
    throw new AvalonError(403, 'ROOM_PASSWORD_REQUIRED', '该房间已设置密码，请输入房间密码后再试');
  }
  if (supplied !== state.password) {
    throw new AvalonError(403, 'INVALID_PASSWORD', '房间密码错误，请重新输入');
  }
}

export function extractActorParam(
  url: URL,
  body?: Record<string, unknown>
): string | undefined {
  if (body && typeof body.player === 'string' && body.player.trim()) {
    return body.player;
  }
  const qp = url.searchParams.get('player');
  return qp && qp.trim() ? qp : undefined;
}

export function toRoomSummary(state: RoomState): RoomSummary {
  return {
    roomId: state.roomId,
    version: state.version,
    phase: state.phase,
    phaseLabel: PHASE_LABELS[state.phase],
    playerCount: state.players.length,
    players: state.players.map((p) => p.name),
    host: state.host,
    hasPassword: Boolean(state.password),
    goodWins: state.questHistory.filter((q) => q.passed).length,
    evilWins: state.questHistory.filter((q) => !q.passed).length,
    createdAt: state.createdAt,
    updatedAt: state.updatedAt,
  };
}

export function buildDocsPayload(origin: string) {
  return {
    ok: true,
    service: 'avalon-judge',
    title: '阿瓦隆服务端审判程序 HTTP API 文档',
    baseUrl: origin,
    transport: 'Pure HTTP JSON REST (无长连接 / 无 WebSocket / 无 SSE)',
    auth: '可选房间密码鉴权（X-Room-Password / body.password / ?password=）；玩家与房主权限通过 player 昵称标识',
    endpoints: [
      { method: 'GET', path: '/api/health', desc: '服务健康检查' },
      { method: 'GET', path: '/api/docs', desc: '获取本接口与规则说明' },
      { method: 'GET', path: '/api/rooms', desc: '获取最近活跃房间列表（自动清理超过 24 小时房间）' },
      {
        method: 'POST',
        path: '/api/rooms',
        body: { roomId: '可选自定义房间号', host: '可选房主昵称', password: '可选房间密码（最多24字符）', config: '可选配置对象' },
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
      {
        method: 'POST',
        path: '/api/rooms/:roomId/join',
        body: { player: '昵称', password: '若设密码需提供' },
        desc: '加入房间（5-10人，严格同房异名；大小写/全半角重复返回 409 DUPLICATE_PLAYER_NAME）',
      },
      { method: 'POST', path: '/api/rooms/:roomId/leave', body: { player: '昵称' }, desc: '离开房间（等待阶段或本局结束后）' },
      {
        method: 'POST',
        path: '/api/rooms/:roomId/kick',
        body: { player: '房主昵称', target: '被踢玩家昵称' },
        desc: '房主在等待阶段踢出指定玩家（仅房主可用）',
      },
      {
        method: 'POST',
        path: '/api/rooms/:roomId/config',
        body: { mode: 'auto|custom', percival: true, morgana: true, mordred: false, oberon: false, ladyOfLake: false },
        desc: '修改对局角色与湖中女神配置（仅等待阶段）',
      },
      {
        method: 'POST',
        path: '/api/rooms/:roomId/start',
        body: { player: '房主昵称', seed: '可选随机种子', shuffleSeats: false },
        desc: '发牌并开始游戏（仅房主可用，需 5-10 名玩家）',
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
        desc: '全员同步暗投是否同意出队（全员投完前彼此不可见，全部投票后统一亮票裁决；支持 approve: boolean 或 vote: "approve"|"reject"）',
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
      {
        method: 'POST',
        path: '/api/rooms/:roomId/reset',
        body: { player: '房主昵称', autoStart: false },
        desc: '重置房间至等待阶段；autoStart 为 true 时直接重洗角色开启新一局（仅房主可用）',
      },
      {
        method: 'DELETE',
        path: '/api/rooms/:roomId',
        desc: '解散并彻底删除房间及其状态（仅房主可用，同时支持 POST /api/rooms/:roomId/delete）',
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

/**
 * Mutate a cloned RoomState for a standard room action endpoint and return the viewer name.
 */
export function applyRoomAction(
  state: RoomState,
  action: string,
  body: Record<string, unknown>
): { viewer?: string } {
  const viewer = typeof body.player === 'string' ? body.player : undefined;

  switch (action) {
    case 'join':
      joinPlayer(state, body.player);
      return { viewer };
    case 'leave':
      leavePlayer(state, body.player);
      return {};
    case 'kick':
      kickPlayer(state, body.player, body.target);
      return { viewer };
    case 'config': {
      const patch = extractConfigPatch(body.config ?? body) ?? {};
      updateConfig(state, patch);
      return { viewer };
    }
    case 'start': {
      const seed = typeof body.seed === 'string' ? body.seed : undefined;
      const shuffleSeats = typeof body.shuffleSeats === 'boolean' ? body.shuffleSeats : false;
      startGame(state, { actor: body.player, seed, shuffleSeats });
      return { viewer };
    }
    case 'propose':
      proposeTeam(state, body.player, body.team);
      return { viewer };
    case 'vote': {
      const approve = parseTeamVote(body);
      submitTeamVote(state, body.player, approve);
      return { viewer };
    }
    case 'quest': {
      const success = parseQuestVote(body);
      submitQuestVote(state, body.player, success);
      return { viewer };
    }
    case 'lady':
      submitLadyInspect(state, body.player, body.target);
      return { viewer };
    case 'assassinate':
      submitAssassinate(state, body.player, body.target);
      return { viewer };
    case 'reset': {
      const autoStart = body.autoStart === true;
      const seed = typeof body.seed === 'string' ? body.seed : undefined;
      const shuffleSeats = typeof body.shuffleSeats === 'boolean' ? body.shuffleSeats : false;
      resetRoom(state, { actor: body.player, autoStart, seed, shuffleSeats });
      return { viewer };
    }
    default:
      throw new AvalonError(404, 'NOT_FOUND', 'API 路径不存在');
  }
}
