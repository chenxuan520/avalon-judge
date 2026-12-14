export type Alignment = 'good' | 'evil';

export type Role =
  | 'merlin'
  | 'percival'
  | 'servant'
  | 'assassin'
  | 'morgana'
  | 'mordred'
  | 'oberon'
  | 'minion';

export type Phase =
  | 'lobby'
  | 'team_select'
  | 'team_vote'
  | 'quest_vote'
  | 'lady_inspect'
  | 'assassinate'
  | 'finished';

export type WinReason =
  | 'three_succeeded_quests'
  | 'assassination_missed'
  | 'three_failed_quests'
  | 'five_rejections'
  | 'merlin_assassinated';

export interface GameConfig {
  mode: 'auto' | 'custom';
  percival: boolean;
  morgana: boolean;
  mordred: boolean;
  oberon: boolean;
  ladyOfLake: boolean;
}

export interface Player {
  name: string;
  seat: number;
  role: Role | null;
  alignment: Alignment | null;
}

export interface ProposalRecord {
  questNumber: number;
  proposalNumber: number;
  leader: string;
  team: string[];
  votes: Record<string, boolean>;
  approveCount: number;
  rejectCount: number;
  approved: boolean;
  timestamp: number;
}

export interface QuestRecord {
  questNumber: number;
  leader: string;
  team: string[];
  successCount: number;
  failCount: number;
  requiredFails: number;
  passed: boolean;
  votesByPlayer: Record<string, boolean>;
  timestamp: number;
}

export interface LadyInspection {
  afterQuest: number;
  inspector: string;
  target: string;
  alignment: Alignment;
  timestamp: number;
}

export interface AssassinationRecord {
  assassin: string;
  target: string;
  hitMerlin: boolean;
  timestamp: number;
}

export interface GameEvent {
  seq: number;
  type: string;
  message: string;
  timestamp: number;
}

export interface RoomState {
  roomId: string;
  createdAt: number;
  updatedAt: number;
  version: number;
  phase: Phase;
  host: string | null;
  password?: string | null;
  config: GameConfig;
  players: Player[];
  questNumber: number;
  leaderIndex: number;
  rejectTrack: number;
  proposedTeam: string[];
  teamVotes: Record<string, boolean>;
  questVotes: Record<string, boolean>;
  proposalHistory: ProposalRecord[];
  questHistory: QuestRecord[];
  ladyHolder: string | null;
  ladyHistoryHolders: string[];
  ladyInspections: LadyInspection[];
  assassination: AssassinationRecord | null;
  winner: Alignment | null;
  winReason: WinReason | null;
  events: GameEvent[];
}

export interface RoleMetadata {
  role: Role;
  name: string;
  alignment: Alignment;
  alignmentName: string;
  description: string;
  nightVision: string;
  seenBy: string;
}

export interface PlannedRoleItem {
  role: Role;
  name: string;
  alignment: Alignment;
  count: number;
}

export interface VisionTarget {
  name: string;
  seat: number;
  label: string;
}

export interface PrivateView {
  player: string;
  seat: number;
  role: Role;
  roleName: string;
  alignment: Alignment;
  alignmentName: string;
  description: string;
  vision: VisionTarget[];
  ladyResults: LadyInspection[];
  myTeamVote: boolean | null;
  myQuestVote: boolean | null;
}

export interface QuestPlanItem {
  questNumber: number;
  teamSize: number;
  requiredFails: number;
  status: 'completed' | 'current' | 'upcoming';
  result: Omit<QuestRecord, 'votesByPlayer'> | null;
}

export interface PublicPlayer {
  name: string;
  seat: number;
  isHost: boolean;
  isLeader: boolean;
  isOnProposedTeam: boolean;
  hasVotedTeam: boolean;
  hasSubmittedQuest: boolean;
  hasLadyOfLake: boolean;
  hadLadyOfLake: boolean;
  role: Role | null;
  roleName: string | null;
  alignment: Alignment | null;
  alignmentName: string | null;
}

export interface PublicView {
  roomId: string;
  createdAt: number;
  updatedAt: number;
  version: number;
  phase: Phase;
  phaseLabel: string;
  host: string | null;
  hasPassword: boolean;
  config: GameConfig;
  configValidation: {
    valid: boolean;
    error: string | null;
  };
  plannedRoles: PlannedRoleItem[];
  playerCount: number;
  players: PublicPlayer[];
  questNumber: number;
  currentLeader: string | null;
  requiredTeamSize: number | null;
  rejectTrack: number;
  proposedTeam: string[];
  teamVoteProgress: {
    votedPlayers: string[];
    votedCount: number;
    totalPlayers: number;
  };
  questVoteProgress: {
    submittedPlayers: string[];
    submittedCount: number;
    totalTeamSize: number;
  };
  goodWins: number;
  evilWins: number;
  questPlan: QuestPlanItem[];
  proposalHistory: ProposalRecord[];
  questHistory: Array<Omit<QuestRecord, 'votesByPlayer'>>;
  ladyHolder: string | null;
  ladyHistoryHolders: string[];
  ladyEligibleTargets: string[];
  ladyInspections: Array<Omit<LadyInspection, 'alignment'> & { alignment?: Alignment }>;
  assassinPlayer: string | null;
  assassination: AssassinationRecord | null;
  winner: Alignment | null;
  winnerName: string | null;
  winReason: WinReason | null;
  winReasonText: string | null;
  events: GameEvent[];
  privateView: PrivateView | null;
}

export interface JudgeView extends PublicView {
  allRoles: Array<{
    name: string;
    seat: number;
    role: Role | null;
    roleName: string | null;
    alignment: Alignment | null;
    alignmentName: string | null;
  }>;
  rawTeamVotes: Record<string, boolean>;
  rawQuestVotes: Record<string, boolean>;
  questVotesByPlayer: Record<number, Record<string, boolean>>;
  ladyInspectionsFull: LadyInspection[];
}

export class AvalonError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AvalonError';
    this.status = status;
    this.code = code;
  }
}

export const QUEST_TEAM_SIZES: Record<number, readonly [number, number, number, number, number]> = {
  5: [2, 3, 2, 3, 3],
  6: [2, 3, 4, 3, 4],
  7: [2, 3, 3, 4, 4],
  8: [3, 4, 4, 5, 5],
  9: [3, 4, 4, 5, 5],
  10: [3, 4, 4, 5, 5],
};

export const EVIL_COUNTS: Record<number, number> = {
  5: 2,
  6: 2,
  7: 3,
  8: 3,
  9: 3,
  10: 4,
};

export const ROLE_INFO: Record<Role, RoleMetadata> = {
  merlin: {
    role: 'merlin',
    name: '梅林',
    alignment: 'good',
    alignmentName: '好人阵营',
    description: '你知道除莫德雷德之外的所有坏人身份，但必须隐藏自己，避免在好人胜利后被刺客刺杀。',
    nightVision: '可见刺客、莫甘娜、奥伯伦、爪牙（看不到莫德雷德）',
    seenBy: '派西维尔（与莫甘娜一同作为候选出现）',
  },
  percival: {
    role: 'percival',
    name: '派西维尔',
    alignment: 'good',
    alignmentName: '好人阵营',
    description: '你能看到梅林与莫甘娜，但无法分辨谁是真正的梅林，需要通过发言判断并保护真梅林。',
    nightVision: '可见梅林与莫甘娜（按座位排序展示，不区分真假）',
    seenBy: '无玩家可在夜间看到你',
  },
  servant: {
    role: 'servant',
    name: '亚瑟的忠臣',
    alignment: 'good',
    alignmentName: '好人阵营',
    description: '没有特殊夜间视野，通过投票与发言寻找同伴、推动正义任务成功。',
    nightVision: '无夜间视野',
    seenBy: '无玩家可在夜间看到你',
  },
  assassin: {
    role: 'assassin',
    name: '刺客',
    alignment: 'evil',
    alignmentName: '坏人阵营',
    description: '坏人核心角色。当好人率先完成三次任务时，你有一次刺杀梅林翻盘的机会。',
    nightVision: '可见莫甘娜、莫德雷德、爪牙等坏人队友（看不到奥伯伦）',
    seenBy: '梅林及其他除奥伯伦外的坏人队友',
  },
  morgana: {
    role: 'morgana',
    name: '莫甘娜',
    alignment: 'evil',
    alignmentName: '坏人阵营',
    description: '在派西维尔的视野中你会与梅林一同出现，借此伪装梅林误导派西维尔。',
    nightVision: '可见刺客、莫德雷德、爪牙等坏人队友（看不到奥伯伦）',
    seenBy: '梅林、派西维尔（伪装候选）、除奥伯伦外的坏人队友',
  },
  mordred: {
    role: 'mordred',
    name: '莫德雷德',
    alignment: 'evil',
    alignmentName: '坏人阵营',
    description: '梅林无法在夜间看到你的身份，你可以潜伏在好人阵营中制造混乱。',
    nightVision: '可见刺客、莫甘娜、爪牙等坏人队友（看不到奥伯伦）',
    seenBy: '除奥伯伦外的坏人队友（梅林看不到你）',
  },
  oberon: {
    role: 'oberon',
    name: '奥伯伦',
    alignment: 'evil',
    alignmentName: '坏人阵营',
    description: '你看不到坏人队友，其他坏人也看不到你，但梅林仍能看到你。',
    nightVision: '无夜间视野（不知道坏人队友是谁）',
    seenBy: '仅梅林可见（坏人队友也看不到你）',
  },
  minion: {
    role: 'minion',
    name: '莫德雷德的爪牙',
    alignment: 'evil',
    alignmentName: '坏人阵营',
    description: '普通坏人角色，夜间与除奥伯伦外的坏人队友互认身份。',
    nightVision: '可见刺客、莫甘娜、莫德雷德及其他爪牙（看不到奥伯伦）',
    seenBy: '梅林及其他除奥伯伦外的坏人队友',
  },
};

export const PHASE_LABELS: Record<Phase, string> = {
  lobby: '等待集结',
  team_select: '队长组队',
  team_vote: '全员投票',
  quest_vote: '执行任务',
  lady_inspect: '湖中女神验人',
  assassinate: '刺客刺杀',
  finished: '游戏结束',
};

export const WIN_REASON_LABELS: Record<WinReason, string> = {
  three_succeeded_quests: '好人率先完成 3 次任务，且场上无刺客，好人直接获胜',
  assassination_missed: '好人完成 3 次任务，刺客未能刺中梅林，好人阵营获胜',
  three_failed_quests: '坏人成功破坏 3 次任务，坏人阵营获胜',
  five_rejections: '同一轮连续 5 次组队被否决（流局），坏人阵营直接获胜',
  merlin_assassinated: '刺客精准刺杀梅林，坏人阵营逆转获胜',
};

const DEFAULT_CONFIG: GameConfig = {
  mode: 'auto',
  percival: true,
  morgana: true,
  mordred: false,
  oberon: false,
  ladyOfLake: false,
};

export function requiredFails(playerCount: number, questNumber: number): number {
  return playerCount >= 7 && questNumber === 4 ? 2 : 1;
}

export function normalizePlayerName(name: unknown): string {
  if (typeof name !== 'string') {
    throw new AvalonError(400, 'INVALID_PLAYER_NAME', '玩家昵称必须是字符串');
  }
  const trimmed = name.replace(/[\u200B\u200C\uFEFF]/g, '').trim();
  if (!trimmed || !trimmed.replace(/\u200D/g, '').trim()) {
    throw new AvalonError(400, 'INVALID_PLAYER_NAME', '玩家昵称不能为空');
  }
  if (trimmed.length > 24) {
    throw new AvalonError(400, 'INVALID_PLAYER_NAME', '玩家昵称不能超过 24 个字符');
  }
  return trimmed;
}

export function normalizePlayerKey(name: string): string {
  return name
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function normalizeRoomPassword(raw: unknown): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new AvalonError(400, 'INVALID_ROOM_PASSWORD', '房间密码必须是字符串');
  }
  const trimmed = raw.replace(/[\u200B\u200C\uFEFF]/g, '').trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > 24) {
    throw new AvalonError(400, 'INVALID_ROOM_PASSWORD', '房间密码不能超过 24 个字符');
  }
  return trimmed;
}

export function defaultAutoRoles(playerCount: number): Role[] {
  switch (playerCount) {
    case 5:
      return ['merlin', 'percival', 'servant', 'morgana', 'assassin'];
    case 6:
      return ['merlin', 'percival', 'servant', 'servant', 'morgana', 'assassin'];
    case 7:
      return ['merlin', 'percival', 'servant', 'servant', 'morgana', 'assassin', 'oberon'];
    case 8:
      return ['merlin', 'percival', 'servant', 'servant', 'servant', 'morgana', 'assassin', 'minion'];
    case 9:
      return ['merlin', 'percival', 'servant', 'servant', 'servant', 'servant', 'morgana', 'assassin', 'mordred'];
    case 10:
      return [
        'merlin',
        'percival',
        'servant',
        'servant',
        'servant',
        'servant',
        'morgana',
        'assassin',
        'mordred',
        'oberon',
      ];
    default:
      throw new AvalonError(400, 'INVALID_PLAYER_COUNT', '阿瓦隆仅支持 5 至 10 名玩家');
  }
}

export function buildRolePool(playerCount: number, config: GameConfig): Role[] {
  if (playerCount < 5 || playerCount > 10) {
    throw new AvalonError(400, 'INVALID_PLAYER_COUNT', '阿瓦隆仅支持 5 至 10 名玩家');
  }
  if (config.mode === 'auto') {
    return defaultAutoRoles(playerCount);
  }

  const evilCount = EVIL_COUNTS[playerCount];
  const goodCount = playerCount - evilCount;

  const goodRoles: Role[] = ['merlin'];
  if (config.percival) goodRoles.push('percival');

  const evilRoles: Role[] = ['assassin'];
  if (config.morgana) evilRoles.push('morgana');
  if (config.mordred) evilRoles.push('mordred');
  if (config.oberon) evilRoles.push('oberon');

  if (goodRoles.length > goodCount) {
    throw new AvalonError(
      400,
      'INVALID_ROLE_CONFIG',
      `${playerCount} 人局最多包含 ${goodCount} 名好人，无法容纳当前好人特殊角色`
    );
  }
  if (evilRoles.length > evilCount) {
    throw new AvalonError(
      400,
      'INVALID_ROLE_CONFIG',
      `${playerCount} 人局仅包含 ${evilCount} 名坏人（含刺客），最多可额外选择 ${evilCount - 1} 个坏人特殊角色`
    );
  }

  while (goodRoles.length < goodCount) goodRoles.push('servant');
  while (evilRoles.length < evilCount) evilRoles.push('minion');

  return [...goodRoles, ...evilRoles];
}

const CANONICAL_ROLE_ORDER: readonly Role[] = [
  'merlin',
  'percival',
  'servant',
  'assassin',
  'morgana',
  'mordred',
  'oberon',
  'minion',
];

export function summarizeRolePool(roles: Role[]): PlannedRoleItem[] {
  const counts = new Map<Role, number>();
  for (const role of roles) {
    counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  const summary: PlannedRoleItem[] = [];
  for (const role of CANONICAL_ROLE_ORDER) {
    const count = counts.get(role) ?? 0;
    if (count > 0) {
      const meta = ROLE_INFO[role];
      summary.push({
        role,
        name: meta.name,
        alignment: meta.alignment,
        count,
      });
    }
  }
  return summary;
}

function createRng(seed?: string): () => number {
  if (seed !== undefined && seed !== '') {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    let state = h >>> 0 || 1;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  return () => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] / 4294967296;
  };
}

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function addEvent(state: RoomState, type: string, message: string, timestamp: number): void {
  const seq = state.events.length > 0 ? state.events[state.events.length - 1].seq + 1 : 1;
  state.events.push({ seq, type, message, timestamp });
  if (state.events.length > 200) {
    state.events.splice(0, state.events.length - 200);
  }
}

function touch(state: RoomState, timestamp = Date.now()): void {
  state.updatedAt = timestamp;
  state.version += 1;
}

function findPlayer(state: RoomState, playerName: string): Player {
  const clean = normalizePlayerName(playerName);
  const found = state.players.find((p) => p.name === clean);
  if (!found) {
    throw new AvalonError(404, 'PLAYER_NOT_FOUND', `玩家「${clean}」不在该房间中`);
  }
  return found;
}

export function assertHost(state: RoomState, actor: unknown, actionLabel: string): string {
  if (!state.host) {
    throw new AvalonError(409, 'NO_HOST', '当前房间暂无房主');
  }
  let cleanActor = '';
  if (typeof actor === 'string') {
    cleanActor = actor.replace(/[\u200B\u200C\uFEFF]/g, '').trim();
  }
  if (!cleanActor || cleanActor !== state.host) {
    throw new AvalonError(403, 'NOT_HOST', `仅房主「${state.host}」可以${actionLabel}`);
  }
  return cleanActor;
}

export function assertCanDeleteRoom(state: RoomState, actor?: unknown): void {
  if (!state.host) {
    return;
  }
  assertHost(state, actor, '解散房间');
}

function advanceQuest(state: RoomState, now: number): void {
  state.questNumber += 1;
  state.leaderIndex = (state.leaderIndex + 1) % state.players.length;
  state.rejectTrack = 0;
  state.proposedTeam = [];
  state.teamVotes = {};
  state.questVotes = {};
  state.phase = 'team_select';
  const nextLeader = state.players[state.leaderIndex].name;
  addEvent(
    state,
    'quest_advance',
    `进入第 ${state.questNumber} 轮任务（需 ${QUEST_TEAM_SIZES[state.players.length][state.questNumber - 1]} 人），队长为「${nextLeader}」`,
    now
  );
}

export function createRoomState(
  roomId: string,
  options?: { host?: string; config?: Partial<GameConfig>; password?: unknown; now?: number }
): RoomState {
  const now = options?.now ?? Date.now();
  const password = normalizeRoomPassword(options?.password);
  const state: RoomState = {
    roomId,
    createdAt: now,
    updatedAt: now,
    version: 1,
    phase: 'lobby',
    host: null,
    password,
    config: { ...DEFAULT_CONFIG },
    players: [],
    questNumber: 0,
    leaderIndex: 0,
    rejectTrack: 0,
    proposedTeam: [],
    teamVotes: {},
    questVotes: {},
    proposalHistory: [],
    questHistory: [],
    ladyHolder: null,
    ladyHistoryHolders: [],
    ladyInspections: [],
    assassination: null,
    winner: null,
    winReason: null,
    events: [
      {
        seq: 1,
        type: 'room_created',
        message: `房间 ${roomId} 已创建${password ? '（密码房间）' : ''}`,
        timestamp: now,
      },
    ],
  };

  if (options?.config) {
    updateConfig(state, options.config, now);
  }
  if (options?.host && options.host.trim()) {
    joinPlayer(state, options.host, now);
  }
  return state;
}

export function joinPlayer(state: RoomState, name: unknown, now = Date.now()): RoomState {
  const cleanName = normalizePlayerName(name);
  if (state.phase !== 'lobby') {
    throw new AvalonError(409, 'GAME_ALREADY_STARTED', '游戏已经开始，当前阶段无法加入新玩家');
  }
  const cleanKey = normalizePlayerKey(cleanName);
  const duplicate = state.players.find((p) => normalizePlayerKey(p.name) === cleanKey);
  if (duplicate) {
    const msg =
      duplicate.name === cleanName
        ? `昵称「${cleanName}」已被使用，请更换一个不同的昵称`
        : `昵称「${cleanName}」与房间内玩家「${duplicate.name}」重名，请更换一个不同的昵称`;
    throw new AvalonError(409, 'DUPLICATE_PLAYER_NAME', msg);
  }
  if (state.players.length >= 10) {
    throw new AvalonError(409, 'ROOM_FULL', '房间已满（最多支持 10 名玩家）');
  }

  state.players.push({
    name: cleanName,
    seat: state.players.length,
    role: null,
    alignment: null,
  });
  if (!state.host) {
    state.host = cleanName;
  }
  addEvent(state, 'player_joined', `玩家「${cleanName}」加入了房间（当前 ${state.players.length} 人）`, now);
  touch(state, now);
  return state;
}

export function leavePlayer(state: RoomState, name: unknown, now = Date.now()): RoomState {
  const cleanName = normalizePlayerName(name);
  if (state.phase !== 'lobby' && state.phase !== 'finished') {
    throw new AvalonError(409, 'GAME_ALREADY_STARTED', '对局进行中无法退出房间（可在等待阶段或本局结束后退出）');
  }
  const index = state.players.findIndex((p) => p.name === cleanName);
  if (index === -1) {
    throw new AvalonError(404, 'PLAYER_NOT_FOUND', `玩家「${cleanName}」不在房间中`);
  }
  const wasHost = state.host === cleanName;
  state.players.splice(index, 1);
  state.players.forEach((p, idx) => {
    p.seat = idx;
  });
  if (wasHost) {
    state.host = state.players[0]?.name ?? null;
  }
  const hostSuffix = wasHost && state.host ? `，房主已移交至「${state.host}」` : '';
  addEvent(state, 'player_left', `玩家「${cleanName}」离开了房间${hostSuffix}（当前 ${state.players.length} 人）`, now);
  touch(state, now);
  return state;
}

export function kickPlayer(
  state: RoomState,
  actor: unknown,
  target: unknown,
  now = Date.now()
): RoomState {
  if (state.phase !== 'lobby') {
    throw new AvalonError(409, 'GAME_ALREADY_STARTED', '游戏已经开始，仅可在等待阶段踢出玩家');
  }
  const hostName = assertHost(state, actor, '踢出玩家');
  const cleanTarget = normalizePlayerName(target);
  if (cleanTarget === hostName) {
    throw new AvalonError(400, 'CANNOT_KICK_SELF', '房主不能踢出自己，如需离开请点击退出或解散房间');
  }
  const index = state.players.findIndex((p) => p.name === cleanTarget);
  if (index === -1) {
    throw new AvalonError(404, 'PLAYER_NOT_FOUND', `玩家「${cleanTarget}」不在房间中`);
  }
  state.players.splice(index, 1);
  state.players.forEach((p, idx) => {
    p.seat = idx;
  });
  addEvent(
    state,
    'player_kicked',
    `房主「${hostName}」将玩家「${cleanTarget}」移出了房间（当前 ${state.players.length} 人）`,
    now
  );
  touch(state, now);
  return state;
}

export function updateConfig(
  state: RoomState,
  patch: Partial<GameConfig>,
  now = Date.now()
): RoomState {
  if (state.phase !== 'lobby') {
    throw new AvalonError(409, 'GAME_ALREADY_STARTED', '仅可在等待阶段修改对局配置');
  }

  const next: GameConfig = { ...state.config };
  let roleFieldTouched = false;

  if (typeof patch.percival === 'boolean') {
    next.percival = patch.percival;
    roleFieldTouched = true;
  }
  if (typeof patch.morgana === 'boolean') {
    next.morgana = patch.morgana;
    roleFieldTouched = true;
  }
  if (typeof patch.mordred === 'boolean') {
    next.mordred = patch.mordred;
    roleFieldTouched = true;
  }
  if (typeof patch.oberon === 'boolean') {
    next.oberon = patch.oberon;
    roleFieldTouched = true;
  }
  if (typeof patch.ladyOfLake === 'boolean') {
    next.ladyOfLake = patch.ladyOfLake;
  }

  if (patch.mode === 'auto' || patch.mode === 'custom') {
    next.mode = patch.mode;
  } else if (roleFieldTouched) {
    next.mode = 'custom';
  }

  const changed =
    next.mode !== state.config.mode ||
    next.percival !== state.config.percival ||
    next.morgana !== state.config.morgana ||
    next.mordred !== state.config.mordred ||
    next.oberon !== state.config.oberon ||
    next.ladyOfLake !== state.config.ladyOfLake;

  if (!changed) {
    return state;
  }

  state.config = next;
  addEvent(
    state,
    'config_updated',
    `配置已更新（${next.mode === 'auto' ? '经典自动配置' : '自定义角色'}${next.ladyOfLake ? ' · 含湖中女神' : ''}）`,
    now
  );
  touch(state, now);
  return state;
}

export function startGame(
  state: RoomState,
  options?: { actor?: unknown; seed?: string; shuffleSeats?: boolean; now?: number }
): RoomState {
  const now = options?.now ?? Date.now();
  if (state.phase !== 'lobby') {
    throw new AvalonError(409, 'GAME_ALREADY_STARTED', '游戏已经开始');
  }
  if (state.host || state.players.length > 0) {
    assertHost(state, options?.actor, '开始游戏');
  }
  const n = state.players.length;
  if (n < 5 || n > 10) {
    throw new AvalonError(400, 'INVALID_PLAYER_COUNT', `阿瓦隆需要 5 至 10 名玩家才能开局（当前 ${n} 人）`);
  }
  if (new Set(state.players.map((p) => normalizePlayerKey(p.name))).size !== n) {
    throw new AvalonError(409, 'DUPLICATE_PLAYER_NAME', '房间内存在重复昵称，无法开始游戏');
  }

  const roles = buildRolePool(n, state.config);
  const rng = createRng(options?.seed);

  if (options?.shuffleSeats) {
    shuffleInPlace(state.players, rng);
    state.players.forEach((p, idx) => {
      p.seat = idx;
    });
  }

  shuffleInPlace(roles, rng);
  state.players.forEach((p, idx) => {
    const role = roles[idx];
    p.role = role;
    p.alignment = ROLE_INFO[role].alignment;
  });

  state.leaderIndex = Math.floor(rng() * n);
  state.questNumber = 1;
  state.rejectTrack = 0;
  state.proposedTeam = [];
  state.teamVotes = {};
  state.questVotes = {};
  state.proposalHistory = [];
  state.questHistory = [];
  state.ladyInspections = [];
  state.assassination = null;
  state.winner = null;
  state.winReason = null;

  if (state.config.ladyOfLake) {
    const holder = state.players[(state.leaderIndex + n - 1) % n].name;
    state.ladyHolder = holder;
    state.ladyHistoryHolders = [holder];
  } else {
    state.ladyHolder = null;
    state.ladyHistoryHolders = [];
  }

  state.phase = 'team_select';
  const leaderName = state.players[state.leaderIndex].name;
  const teamSize = QUEST_TEAM_SIZES[n][0];
  addEvent(
    state,
    'game_started',
    `游戏开始（${n}人局）！第 1 轮需要 ${teamSize} 人出队，首任队长为「${leaderName}」${
      state.ladyHolder ? `，湖中女神初始持有者为「${state.ladyHolder}」` : ''
    }`,
    now
  );
  touch(state, now);
  return state;
}

export function computePrivateView(state: RoomState, playerName: string): PrivateView | null {
  if (state.phase === 'lobby') {
    return null;
  }
  const player = findPlayer(state, playerName);
  if (!player.role || !player.alignment) {
    return null;
  }

  const sortedPlayers = [...state.players].sort((a, b) => a.seat - b.seat);
  const hasMorgana = sortedPlayers.some((p) => p.role === 'morgana');
  const vision: VisionTarget[] = [];

  switch (player.role) {
    case 'merlin':
      for (const p of sortedPlayers) {
        if (p.alignment === 'evil' && p.role !== 'mordred') {
          vision.push({ name: p.name, seat: p.seat, label: '坏人阵营' });
        }
      }
      break;
    case 'percival':
      for (const p of sortedPlayers) {
        if (p.role === 'merlin' || p.role === 'morgana') {
          vision.push({
            name: p.name,
            seat: p.seat,
            label: hasMorgana ? '梅林/莫甘娜候选' : '梅林',
          });
        }
      }
      break;
    case 'assassin':
    case 'morgana':
    case 'mordred':
    case 'minion':
      for (const p of sortedPlayers) {
        if (p.name !== player.name && p.alignment === 'evil' && p.role !== 'oberon') {
          vision.push({ name: p.name, seat: p.seat, label: '坏人队友' });
        }
      }
      break;
    case 'oberon':
    case 'servant':
      break;
  }

  const meta = ROLE_INFO[player.role];
  return {
    player: player.name,
    seat: player.seat,
    role: player.role,
    roleName: meta.name,
    alignment: player.alignment,
    alignmentName: meta.alignmentName,
    description: meta.description,
    vision,
    ladyResults: state.ladyInspections.filter((item) => item.inspector === player.name),
    myTeamVote:
      state.phase === 'team_vote' && Object.prototype.hasOwnProperty.call(state.teamVotes, player.name)
        ? state.teamVotes[player.name]
        : null,
    myQuestVote:
      state.phase === 'quest_vote' && Object.prototype.hasOwnProperty.call(state.questVotes, player.name)
        ? state.questVotes[player.name]
        : null,
  };
}

export function proposeTeam(
  state: RoomState,
  playerName: unknown,
  teamInput: unknown,
  now = Date.now()
): RoomState {
  if (state.phase !== 'team_select') {
    throw new AvalonError(409, 'INVALID_PHASE', `当前阶段为「${PHASE_LABELS[state.phase]}」，不能提名出队`);
  }
  const actor = findPlayer(state, normalizePlayerName(playerName));
  const currentLeader = state.players[state.leaderIndex];
  if (actor.name !== currentLeader.name) {
    throw new AvalonError(403, 'NOT_LEADER', `当前队长是「${currentLeader.name}」，仅队长可以选人出队`);
  }
  if (!Array.isArray(teamInput)) {
    throw new AvalonError(400, 'INVALID_TEAM', '出队名单必须是玩家昵称数组');
  }

  const cleanTeam = teamInput.map((member) => normalizePlayerName(member));
  const expectedSize = QUEST_TEAM_SIZES[state.players.length][state.questNumber - 1];
  if (cleanTeam.length !== expectedSize) {
    throw new AvalonError(
      400,
      'INVALID_TEAM_SIZE',
      `第 ${state.questNumber} 轮任务必须选择 ${expectedSize} 名玩家（当前选择了 ${cleanTeam.length} 名）`
    );
  }
  if (new Set(cleanTeam).size !== cleanTeam.length) {
    throw new AvalonError(400, 'DUPLICATE_TEAM_MEMBER', '出队名单中不能包含重复玩家');
  }
  for (const member of cleanTeam) {
    findPlayer(state, member);
  }

  state.proposedTeam = cleanTeam;
  state.teamVotes = {};
  state.phase = 'team_vote';
  addEvent(
    state,
    'team_proposed',
    `队长「${actor.name}」提名第 ${state.questNumber} 轮出队名单：[${cleanTeam.join('、')}]，进入全员投票`,
    now
  );
  touch(state, now);
  return state;
}

export function submitTeamVote(
  state: RoomState,
  playerName: unknown,
  approve: boolean,
  now = Date.now()
): RoomState {
  if (state.phase !== 'team_vote') {
    throw new AvalonError(409, 'INVALID_PHASE', `当前阶段为「${PHASE_LABELS[state.phase]}」，不能进行组队投票`);
  }
  if (typeof approve !== 'boolean') {
    throw new AvalonError(400, 'INVALID_VOTE', '投票参数 approve 必须是布尔值');
  }
  const actor = findPlayer(state, normalizePlayerName(playerName));
  if (Object.prototype.hasOwnProperty.call(state.teamVotes, actor.name)) {
    throw new AvalonError(409, 'ALREADY_VOTED', `玩家「${actor.name}」本轮组队已经投过票`);
  }

  state.teamVotes[actor.name] = approve;

  if (Object.keys(state.teamVotes).length === state.players.length) {
    let approveCount = 0;
    let rejectCount = 0;
    const approveNames: string[] = [];
    const rejectNames: string[] = [];
    const orderedVotes: Record<string, boolean> = {};
    for (const p of state.players) {
      const vote = state.teamVotes[p.name];
      orderedVotes[p.name] = vote;
      if (vote) {
        approveCount += 1;
        approveNames.push(p.name);
      } else {
        rejectCount += 1;
        rejectNames.push(p.name);
      }
    }

    const voteDetail = `赞成：${approveNames.length ? approveNames.join('、') : '无'}｜反对：${
      rejectNames.length ? rejectNames.join('、') : '无'
    }`;

    const approved = approveCount > state.players.length / 2;
    const proposalNumber =
      state.proposalHistory.filter((item) => item.questNumber === state.questNumber).length + 1;
    const leaderName = state.players[state.leaderIndex].name;

    state.proposalHistory.push({
      questNumber: state.questNumber,
      proposalNumber,
      leader: leaderName,
      team: [...state.proposedTeam],
      votes: orderedVotes,
      approveCount,
      rejectCount,
      approved,
      timestamp: now,
    });

    if (approved) {
      state.rejectTrack = 0;
      state.questVotes = {};
      state.phase = 'quest_vote';
      addEvent(
        state,
        'team_vote_passed',
        `组队投票通过（${approveCount} 赞成 / ${rejectCount} 反对；${voteDetail}）！任务小队 [${state.proposedTeam.join('、')}] 开始执行第 ${state.questNumber} 轮任务`,
        now
      );
    } else {
      state.rejectTrack += 1;
      if (state.rejectTrack >= 5) {
        state.proposedTeam = [];
        state.teamVotes = {};
        state.winner = 'evil';
        state.winReason = 'five_rejections';
        state.phase = 'finished';
        addEvent(
          state,
          'five_rejections',
          `组队投票未通过（${approveCount} 赞成 / ${rejectCount} 反对；${voteDetail}），连续流局达到 5 次，坏人阵营直接获胜！`,
          now
        );
      } else {
        state.leaderIndex = (state.leaderIndex + 1) % state.players.length;
        state.proposedTeam = [];
        state.teamVotes = {};
        state.phase = 'team_select';
        const nextLeader = state.players[state.leaderIndex].name;
        addEvent(
          state,
          'team_vote_rejected',
          `组队投票未通过（${approveCount} 赞成 / ${rejectCount} 反对；${voteDetail}，连续流局 ${state.rejectTrack}/5），队长顺延至「${nextLeader}」`,
          now
        );
      }
    }
  }

  touch(state, now);
  return state;
}

export function submitQuestVote(
  state: RoomState,
  playerName: unknown,
  success: boolean,
  now = Date.now()
): RoomState {
  if (state.phase !== 'quest_vote') {
    throw new AvalonError(409, 'INVALID_PHASE', `当前阶段为「${PHASE_LABELS[state.phase]}」，不能执行任务投票`);
  }
  if (typeof success !== 'boolean') {
    throw new AvalonError(400, 'INVALID_QUEST_VOTE', '任务参数 success 必须是布尔值');
  }
  const actor = findPlayer(state, normalizePlayerName(playerName));
  if (!state.proposedTeam.includes(actor.name)) {
    throw new AvalonError(403, 'NOT_ON_TEAM', `玩家「${actor.name}」不在本轮任务小队中`);
  }
  if (Object.prototype.hasOwnProperty.call(state.questVotes, actor.name)) {
    throw new AvalonError(409, 'ALREADY_VOTED', `玩家「${actor.name}」本轮任务已经提交过投票`);
  }
  if (actor.alignment === 'good' && !success) {
    throw new AvalonError(400, 'GOOD_MUST_SUCCEED', '好人阵营只能投任务成功');
  }

  state.questVotes[actor.name] = success;

  if (Object.keys(state.questVotes).length === state.proposedTeam.length) {
    let successCount = 0;
    let failCount = 0;
    const votesByPlayer: Record<string, boolean> = {};
    for (const member of state.proposedTeam) {
      const vote = state.questVotes[member];
      votesByPlayer[member] = vote;
      if (vote) successCount += 1;
      else failCount += 1;
    }

    const reqFails = requiredFails(state.players.length, state.questNumber);
    const passed = failCount < reqFails;
    const leaderName = state.players[state.leaderIndex].name;

    state.questHistory.push({
      questNumber: state.questNumber,
      leader: leaderName,
      team: [...state.proposedTeam],
      successCount,
      failCount,
      requiredFails: reqFails,
      passed,
      votesByPlayer,
      timestamp: now,
    });

    addEvent(
      state,
      'quest_resolved',
      `第 ${state.questNumber} 轮任务结算：${successCount} 成功 / ${failCount} 失败（需 ${reqFails} 败判定失败）→ 任务${
        passed ? '成功' : '失败'
      }`,
      now
    );

    const goodWins = state.questHistory.filter((q) => q.passed).length;
    const evilWins = state.questHistory.filter((q) => !q.passed).length;

    if (evilWins >= 3) {
      state.winner = 'evil';
      state.winReason = 'three_failed_quests';
      state.phase = 'finished';
      addEvent(state, 'game_finished', '坏人已破坏 3 次任务，坏人阵营获胜！', now);
    } else if (goodWins >= 3) {
      const assassin = state.players.find((p) => p.role === 'assassin');
      if (assassin) {
        state.phase = 'assassinate';
        addEvent(
          state,
          'assassinate_started',
          `好人已完成 3 次任务！进入刺客刺杀阶段，刺客「${assassin.name}」请选择刺杀目标`,
          now
        );
      } else {
        state.winner = 'good';
        state.winReason = 'three_succeeded_quests';
        state.phase = 'finished';
        addEvent(state, 'game_finished', '好人完成 3 次任务，好人阵营获胜！', now);
      }
    } else if (
      state.config.ladyOfLake &&
      [2, 3, 4].includes(state.questNumber) &&
      state.ladyHolder
    ) {
      const eligible = state.players.filter(
        (p) => p.name !== state.ladyHolder && !state.ladyHistoryHolders.includes(p.name)
      );
      if (eligible.length > 0) {
        state.phase = 'lady_inspect';
        addEvent(
          state,
          'lady_started',
          `第 ${state.questNumber} 轮任务结束，进入湖中女神阶段，持有者「${state.ladyHolder}」请选择一名玩家查验阵营`,
          now
        );
      } else {
        advanceQuest(state, now);
      }
    } else {
      advanceQuest(state, now);
    }
  }

  touch(state, now);
  return state;
}

export function submitLadyInspect(
  state: RoomState,
  playerName: unknown,
  targetName: unknown,
  now = Date.now()
): RoomState {
  if (state.phase !== 'lady_inspect') {
    throw new AvalonError(409, 'INVALID_PHASE', `当前阶段为「${PHASE_LABELS[state.phase]}」，不能使用湖中女神`);
  }
  const actor = findPlayer(state, normalizePlayerName(playerName));
  if (actor.name !== state.ladyHolder) {
    throw new AvalonError(
      403,
      'NOT_LADY_HOLDER',
      `当前湖中女神持有者是「${state.ladyHolder}」，你无法查验`
    );
  }
  const target = findPlayer(state, normalizePlayerName(targetName));
  if (target.name === actor.name) {
    throw new AvalonError(400, 'INVALID_LADY_TARGET', '不能查验自己');
  }
  if (state.ladyHistoryHolders.includes(target.name)) {
    throw new AvalonError(400, 'LADY_ALREADY_HELD', `玩家「${target.name}」曾持有过湖中女神，不能再次被查验`);
  }
  if (!target.alignment) {
    throw new AvalonError(409, 'INVALID_STATE', '目标玩家尚未分配阵营');
  }

  state.ladyInspections.push({
    afterQuest: state.questNumber,
    inspector: actor.name,
    target: target.name,
    alignment: target.alignment,
    timestamp: now,
  });
  state.ladyHolder = target.name;
  state.ladyHistoryHolders.push(target.name);

  addEvent(
    state,
    'lady_inspected',
    `「${actor.name}」使用湖中女神查验了「${target.name}」的阵营，并将湖中女神移交给「${target.name}」`,
    now
  );

  advanceQuest(state, now);
  touch(state, now);
  return state;
}

export function submitAssassinate(
  state: RoomState,
  playerName: unknown,
  targetName: unknown,
  now = Date.now()
): RoomState {
  if (state.phase !== 'assassinate') {
    throw new AvalonError(409, 'INVALID_PHASE', `当前阶段为「${PHASE_LABELS[state.phase]}」，不能进行刺杀`);
  }
  const actor = findPlayer(state, normalizePlayerName(playerName));
  if (actor.role !== 'assassin') {
    throw new AvalonError(403, 'NOT_ASSASSIN', '只有刺客才能执行刺杀');
  }
  const target = findPlayer(state, normalizePlayerName(targetName));
  if (target.name === actor.name) {
    throw new AvalonError(400, 'CANNOT_ASSASSINATE_SELF', '刺客不能刺杀自己');
  }
  if (target.alignment === 'evil' && target.role !== 'oberon') {
    throw new AvalonError(400, 'CANNOT_ASSASSINATE_KNOWN_EVIL', '刺客不能刺杀已知的坏人队友');
  }

  const hitMerlin = target.role === 'merlin';
  state.assassination = {
    assassin: actor.name,
    target: target.name,
    hitMerlin,
    timestamp: now,
  };

  if (hitMerlin) {
    state.winner = 'evil';
    state.winReason = 'merlin_assassinated';
    addEvent(
      state,
      'assassinated',
      `刺客「${actor.name}」刺杀了「${target.name}」——命中梅林！坏人阵营逆转获胜！`,
      now
    );
  } else {
    state.winner = 'good';
    state.winReason = 'assassination_missed';
    addEvent(
      state,
      'assassinated',
      `刺客「${actor.name}」刺杀了「${target.name}」（真实身份：${
        target.role ? ROLE_INFO[target.role].name : '未知'
      }），未能命中梅林，好人阵营获胜！`,
      now
    );
  }

  state.phase = 'finished';
  touch(state, now);
  return state;
}

export function resetRoom(
  state: RoomState,
  options?: { actor?: unknown; autoStart?: boolean; seed?: string; shuffleSeats?: boolean; now?: number }
): RoomState {
  const now = options?.now ?? Date.now();
  const autoStart = Boolean(options?.autoStart);
  if (state.host || autoStart || state.players.length > 0) {
    assertHost(state, options?.actor, autoStart ? '开启新一局' : '重置房间');
  }
  if (autoStart) {
    const n = state.players.length;
    if (n < 5 || n > 10) {
      throw new AvalonError(
        400,
        'INVALID_PLAYER_COUNT',
        `当前房间仅剩 ${n} 名玩家，需要 5 至 10 名玩家才能直接开局（请先回到等待房补充玩家）`
      );
    }
    buildRolePool(n, state.config);
  }

  state.phase = 'lobby';
  state.players = state.players.map((p, idx) => ({
    name: p.name,
    seat: idx,
    role: null,
    alignment: null,
  }));
  state.questNumber = 0;
  state.leaderIndex = 0;
  state.rejectTrack = 0;
  state.proposedTeam = [];
  state.teamVotes = {};
  state.questVotes = {};
  state.proposalHistory = [];
  state.questHistory = [];
  state.ladyHolder = null;
  state.ladyHistoryHolders = [];
  state.ladyInspections = [];
  state.assassination = null;
  state.winner = null;
  state.winReason = null;

  if (autoStart) {
    addEvent(state, 'room_reset', '房主开启新一局（保留当前玩家与配置）', now);
    return startGame(state, {
      actor: options?.actor,
      seed: options?.seed,
      shuffleSeats: options?.shuffleSeats,
      now,
    });
  }

  addEvent(state, 'room_reset', '房间已重置为等待阶段，保留当前玩家与配置', now);
  touch(state, now);
  return state;
}

export function buildPublicView(state: RoomState, viewerName?: string): PublicView {
  const n = state.players.length;
  const isFinished = state.phase === 'finished';
  const currentLeader =
    state.phase !== 'lobby' && n > 0 && state.players[state.leaderIndex]
      ? state.players[state.leaderIndex].name
      : null;

  let configValid = true;
  let configError: string | null = null;
  let plannedRoles: PlannedRoleItem[] = [];
  if (n >= 5 && n <= 10) {
    try {
      const pool = buildRolePool(n, state.config);
      plannedRoles = summarizeRolePool(pool);
    } catch (err) {
      configValid = false;
      configError = err instanceof Error ? err.message : '配置无效';
    }
  } else {
    configValid = false;
    configError = `当前 ${n} 人，需要 5 至 10 人才能开局`;
  }

  const questSizes = QUEST_TEAM_SIZES[n];
  const questPlan: QuestPlanItem[] = questSizes
    ? questSizes.map((teamSize, idx) => {
        const qNum = idx + 1;
        const record = state.questHistory.find((q) => q.questNumber === qNum);
        let status: QuestPlanItem['status'] = 'upcoming';
        if (record) {
          status = 'completed';
        } else if (state.phase !== 'lobby' && !isFinished && state.questNumber === qNum) {
          status = 'current';
        }
        return {
          questNumber: qNum,
          teamSize,
          requiredFails: requiredFails(n, qNum),
          status,
          result: record
            ? {
                questNumber: record.questNumber,
                leader: record.leader,
                team: [...record.team],
                successCount: record.successCount,
                failCount: record.failCount,
                requiredFails: record.requiredFails,
                passed: record.passed,
                timestamp: record.timestamp,
              }
            : null,
        };
      })
    : [];

  const requiredTeamSize =
    state.phase !== 'lobby' && !isFinished && questSizes && state.questNumber >= 1 && state.questNumber <= 5
      ? questSizes[state.questNumber - 1]
      : null;

  const votedPlayers = state.players
    .filter((p) => Object.prototype.hasOwnProperty.call(state.teamVotes, p.name))
    .map((p) => p.name);

  const submittedPlayers = state.proposedTeam.filter((member) =>
    Object.prototype.hasOwnProperty.call(state.questVotes, member)
  );

  const publicPlayers: PublicPlayer[] = state.players.map((p) => ({
    name: p.name,
    seat: p.seat,
    isHost: state.host === p.name,
    isLeader: currentLeader === p.name && !isFinished,
    isOnProposedTeam: !isFinished && state.proposedTeam.includes(p.name),
    hasVotedTeam: Object.prototype.hasOwnProperty.call(state.teamVotes, p.name),
    hasSubmittedQuest: Object.prototype.hasOwnProperty.call(state.questVotes, p.name),
    hasLadyOfLake: state.ladyHolder === p.name,
    hadLadyOfLake: state.ladyHistoryHolders.includes(p.name),
    role: isFinished ? p.role : null,
    roleName: isFinished && p.role ? ROLE_INFO[p.role].name : null,
    alignment: isFinished ? p.alignment : null,
    alignmentName: isFinished && p.role ? ROLE_INFO[p.role].alignmentName : null,
  }));

  const ladyEligibleTargets =
    state.phase === 'lady_inspect' && state.ladyHolder
      ? state.players
          .filter((p) => p.name !== state.ladyHolder && !state.ladyHistoryHolders.includes(p.name))
          .map((p) => p.name)
      : [];

  const assassinPlayer =
    state.phase === 'assassinate' || isFinished
      ? state.players.find((p) => p.role === 'assassin')?.name ?? null
      : null;

  let privateView: PrivateView | null = null;
  if (viewerName) {
    const cleanViewer = viewerName.replace(/[\u200B\u200C\uFEFF]/g, '').trim();
    if (cleanViewer && state.players.some((p) => p.name === cleanViewer) && state.phase !== 'lobby') {
      privateView = computePrivateView(state, cleanViewer);
    }
  }

  return {
    roomId: state.roomId,
    createdAt: state.createdAt,
    updatedAt: state.updatedAt,
    version: state.version,
    phase: state.phase,
    phaseLabel: PHASE_LABELS[state.phase],
    host: state.host,
    hasPassword: Boolean(state.password),
    config: { ...state.config },
    configValidation: {
      valid: configValid,
      error: configError,
    },
    plannedRoles,
    playerCount: n,
    players: publicPlayers,
    questNumber: state.questNumber,
    currentLeader,
    requiredTeamSize,
    rejectTrack: state.rejectTrack,
    proposedTeam: [...state.proposedTeam],
    teamVoteProgress: {
      votedPlayers,
      votedCount: votedPlayers.length,
      totalPlayers: n,
    },
    questVoteProgress: {
      submittedPlayers,
      submittedCount: submittedPlayers.length,
      totalTeamSize: state.proposedTeam.length,
    },
    goodWins: state.questHistory.filter((q) => q.passed).length,
    evilWins: state.questHistory.filter((q) => !q.passed).length,
    questPlan,
    proposalHistory: state.proposalHistory.map((item) => ({
      ...item,
      team: [...item.team],
      votes: { ...item.votes },
    })),
    questHistory: state.questHistory.map((q) => ({
      questNumber: q.questNumber,
      leader: q.leader,
      team: [...q.team],
      successCount: q.successCount,
      failCount: q.failCount,
      requiredFails: q.requiredFails,
      passed: q.passed,
      timestamp: q.timestamp,
    })),
    ladyHolder: state.ladyHolder,
    ladyHistoryHolders: [...state.ladyHistoryHolders],
    ladyEligibleTargets,
    ladyInspections: state.ladyInspections.map((item) =>
      isFinished
        ? { ...item }
        : {
            afterQuest: item.afterQuest,
            inspector: item.inspector,
            target: item.target,
            timestamp: item.timestamp,
          }
    ),
    assassinPlayer,
    assassination: state.assassination ? { ...state.assassination } : null,
    winner: state.winner,
    winnerName: state.winner ? (state.winner === 'good' ? '好人阵营' : '坏人阵营') : null,
    winReason: state.winReason,
    winReasonText: state.winReason ? WIN_REASON_LABELS[state.winReason] : null,
    events: [...state.events],
    privateView,
  };
}

export function buildJudgeView(state: RoomState): JudgeView {
  const base = buildPublicView(state);
  const questVotesByPlayer: Record<number, Record<string, boolean>> = {};
  for (const q of state.questHistory) {
    questVotesByPlayer[q.questNumber] = { ...q.votesByPlayer };
  }

  return {
    ...base,
    allRoles: state.players.map((p) => ({
      name: p.name,
      seat: p.seat,
      role: p.role,
      roleName: p.role ? ROLE_INFO[p.role].name : null,
      alignment: p.alignment,
      alignmentName: p.role ? ROLE_INFO[p.role].alignmentName : null,
    })),
    rawTeamVotes: { ...state.teamVotes },
    rawQuestVotes: { ...state.questVotes },
    questVotesByPlayer,
    ladyInspectionsFull: state.ladyInspections.map((item) => ({ ...item })),
  };
}
