import { getStore } from '@edgeone/pages-blob';
import {
  AvalonError,
  buildJudgeView,
  buildPublicView,
  createRoomState,
  normalizePlayerName,
  submitQuestVote,
  submitTeamVote,
  type RoomState,
} from './avalon';
import {
  CORS_HEADERS,
  MAX_REGISTRY_ROOMS,
  ROOM_TTL_MS,
  applyRoomAction,
  buildDocsPayload,
  decodeRoomParam,
  errorResponse,
  extractConfigPatch,
  generateRoomId,
  jsonResponse,
  normalizeRoomId,
  parseQuestVote,
  parseTeamVote,
  readJsonBody,
  toRoomSummary,
  type RoomSummary,
} from './http-shared';

export interface EdgeOneContext {
  request: Request;
  params?: Record<string, string | string[]>;
  env?: Record<string, string>;
}

interface BallotRecord {
  player: string;
  value: boolean;
  ts: number;
}

type BlobStore = ReturnType<typeof getRoomStore>;

const ROOM_PREFIX = 'rooms/';
const VOTE_PREFIX = 'votes/';

const roomQueues = new Map<string, Promise<void>>();

/**
 * IRON RULE: Always open the Blob store with strong read-after-write consistency.
 */
function getRoomStore() {
  return getStore({ name: 'avalon-judge', consistency: 'strong' });
}

function roomKey(roomId: string): string {
  return `${ROOM_PREFIX}${roomId}.json`;
}

function votePrefix(roomId: string, epoch: string): string {
  return `${VOTE_PREFIX}${roomId}/${epoch}/`;
}

function ballotKey(roomId: string, epoch: string, playerName: string): string {
  return `${votePrefix(roomId, epoch)}${encodeURIComponent(playerName)}.json`;
}

function getVoteEpoch(state: RoomState): string | null {
  if (state.phase !== 'team_vote' && state.phase !== 'quest_vote') {
    return null;
  }
  const phaseSeq = state.events[state.events.length - 1]?.seq ?? 0;
  return `${state.createdAt}-${state.phase}-${phaseSeq}`;
}

function normalizeApiPath(pathname: string): string {
  let path = pathname.replace(/\/+$/, '') || '/';
  if (path !== '/api' && !path.startsWith('/api/')) {
    path = path === '/' ? '/api' : `/api${path}`;
  }
  return path;
}

function isInternalGatewayHost(host: string): boolean {
  return /(^|\.)qcloudteo\.com(:\d+)?$/i.test(host);
}

function resolvePublicOrigin(request: Request, url: URL, env?: Record<string, string>): string {
  const configured = env?.PUBLIC_ORIGIN?.trim().replace(/\/+$/, '');
  if (configured) {
    return configured;
  }

  const rawProto = request.headers.get('x-forwarded-proto');
  const forwardedProto = rawProto ? rawProto.split(',')[0].trim() : '';

  for (const headerName of ['x-forwarded-host', 'x-original-host', 'x-eo-host', 'host']) {
    const rawHost = request.headers.get(headerName);
    if (!rawHost) continue;
    const host = rawHost.split(',')[0].trim();
    if (host && !isInternalGatewayHost(host)) {
      const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
      const proto = forwardedProto || (isLocal ? 'http' : 'https');
      return `${proto}://${host}`;
    }
  }

  for (const headerName of ['origin', 'referer']) {
    const rawUrl = request.headers.get(headerName);
    if (!rawUrl) continue;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.host && !isInternalGatewayHost(parsed.host)) {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed origin/referer headers
    }
  }

  if (url.host && !isInternalGatewayHost(url.host)) {
    return url.origin;
  }

  return 'https://avalon.androidftp.top';
}

function runRoomSerialized<T>(roomId: string, fn: () => Promise<T>): Promise<T> {
  const prev = roomQueues.get(roomId) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const tail = next.then(
    () => undefined,
    () => undefined
  );
  roomQueues.set(roomId, tail);
  void tail.finally(() => {
    if (roomQueues.get(roomId) === tail) {
      roomQueues.delete(roomId);
    }
  });
  return next;
}

async function purgeVoteBlobs(store: BlobStore, roomId: string): Promise<void> {
  try {
    const { blobs } = await store.list({ prefix: `${VOTE_PREFIX}${roomId}/` });
    await Promise.all(blobs.map((b) => store.delete(b.key).catch(() => undefined)));
  } catch {
    // Best-effort cleanup of auxiliary vote blobs
  }
}

async function purgeRoomBlobs(store: BlobStore, roomId: string): Promise<void> {
  await Promise.all([
    store.delete(roomKey(roomId)).catch(() => undefined),
    purgeVoteBlobs(store, roomId),
  ]);
}

async function loadRawRoom(store: BlobStore, roomId: string): Promise<RoomState | undefined> {
  const state = (await store.get(roomKey(roomId), { type: 'json' })) as RoomState | null;
  if (!state) {
    return undefined;
  }
  if (Date.now() - state.updatedAt > ROOM_TTL_MS) {
    await purgeRoomBlobs(store, roomId);
    return undefined;
  }
  return state;
}

function decodeBallotPlayer(key: string, prefix: string): string | null {
  if (!key.startsWith(prefix) || !key.endsWith('.json')) {
    return null;
  }
  const encoded = key.slice(prefix.length, -5);
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

async function hydrateVotes(store: BlobStore, state: RoomState, depth = 0): Promise<RoomState> {
  const epoch = getVoteEpoch(state);
  if (!epoch) {
    return state;
  }

  const prefix = votePrefix(state.roomId, epoch);
  const { blobs } = await store.list({ prefix });
  const existingVotes = state.phase === 'team_vote' ? state.teamVotes : state.questVotes;

  const missingKeys: string[] = [];
  for (const blob of blobs) {
    const playerName = decodeBallotPlayer(blob.key, prefix);
    if (!playerName) continue;
    if (!Object.prototype.hasOwnProperty.call(existingVotes, playerName)) {
      missingKeys.push(blob.key);
    }
  }

  if (missingKeys.length === 0) {
    return state;
  }

  const rawBallots = await Promise.all(
    missingKeys.map((key) => store.get(key, { type: 'json' }) as Promise<BallotRecord | null>)
  );

  const seatOrder = new Map<string, number>();
  state.players.forEach((p, idx) => seatOrder.set(p.name, idx));

  const validBallots = rawBallots
    .filter(
      (b): b is BallotRecord =>
        Boolean(b && typeof b.player === 'string' && typeof b.value === 'boolean')
    )
    .sort((a, b) => (seatOrder.get(a.player) ?? 999) - (seatOrder.get(b.player) ?? 999));

  if (validBallots.length === 0) {
    return state;
  }

  const merged = structuredClone(state);
  let replayed = false;

  for (const ballot of validBallots) {
    if (merged.phase !== state.phase) {
      break;
    }
    const ts = typeof ballot.ts === 'number' ? ballot.ts : Date.now();
    if (merged.phase === 'team_vote') {
      const isPlayer = merged.players.some((p) => p.name === ballot.player);
      if (isPlayer && !Object.prototype.hasOwnProperty.call(merged.teamVotes, ballot.player)) {
        submitTeamVote(merged, ballot.player, ballot.value, ts);
        replayed = true;
      }
    } else if (merged.phase === 'quest_vote') {
      const isOnTeam = merged.proposedTeam.includes(ballot.player);
      if (isOnTeam && !Object.prototype.hasOwnProperty.call(merged.questVotes, ballot.player)) {
        try {
          submitQuestVote(merged, ballot.player, ballot.value, ts);
          replayed = true;
        } catch {
          // Ignore invalid ballot (e.g. if mutated externally)
        }
      }
    }
  }

  if (!replayed) {
    return state;
  }

  if (depth < 3) {
    const latest = await loadRawRoom(store, merged.roomId);
    if (latest && latest.createdAt === state.createdAt) {
      const latestSeq = latest.events[latest.events.length - 1]?.seq ?? 0;
      const startSeq = state.events[state.events.length - 1]?.seq ?? 0;
      if (latestSeq > startSeq || latest.phase !== state.phase) {
        return hydrateVotes(store, latest, depth + 1);
      }
      const latestCount = Object.keys(
        latest.phase === 'team_vote' ? latest.teamVotes : latest.questVotes
      ).length;
      const mergedCount = Object.keys(
        merged.phase === 'team_vote' ? merged.teamVotes : merged.questVotes
      ).length;
      if (merged.phase === latest.phase && latestCount > mergedCount) {
        return hydrateVotes(store, latest, depth + 1);
      }
    }
  }

  await store.setJSON(roomKey(merged.roomId), merged);
  return merged;
}

async function loadRoom(store: BlobStore, roomId: string): Promise<RoomState | undefined> {
  const raw = await loadRawRoom(store, roomId);
  if (!raw) {
    return undefined;
  }
  return hydrateVotes(store, raw);
}

async function requireRoom(store: BlobStore, roomId: string): Promise<RoomState> {
  const state = await loadRoom(store, roomId);
  if (!state) {
    throw new AvalonError(404, 'ROOM_NOT_FOUND', '房间不存在或已过期');
  }
  return state;
}

async function handleListRooms(store: BlobStore): Promise<Response> {
  const now = Date.now();
  const { blobs } = await store.list({ prefix: ROOM_PREFIX });
  const rawRooms = await Promise.all(
    blobs
      .filter((b) => b.key.endsWith('.json'))
      .map((b) => store.get(b.key, { type: 'json' }) as Promise<RoomState | null>)
  );

  const expiredIds: string[] = [];
  const active: RoomSummary[] = [];

  for (const room of rawRooms) {
    if (!room || !room.roomId) continue;
    if (now - room.updatedAt > ROOM_TTL_MS) {
      expiredIds.push(room.roomId);
    } else {
      active.push(toRoomSummary(room));
    }
  }

  if (expiredIds.length > 0) {
    await Promise.all(expiredIds.map((id) => purgeRoomBlobs(store, id)));
  }

  active.sort((a, b) => b.updatedAt - a.updatedAt);
  if (active.length > MAX_REGISTRY_ROOMS) {
    active.length = MAX_REGISTRY_ROOMS;
  }

  return jsonResponse({ ok: true, rooms: active });
}

async function handleCreateRoom(store: BlobStore, request: Request): Promise<Response> {
  const body = await readJsonBody(request);
  const host = typeof body.host === 'string' ? body.host : undefined;
  const config = extractConfigPatch(body.config);
  const customRoomId =
    body.roomId !== undefined && body.roomId !== '' ? normalizeRoomId(body.roomId) : null;

  if (customRoomId) {
    return runRoomSerialized(customRoomId, async () => {
      const existing = await loadRawRoom(store, customRoomId);
      if (existing) {
        throw new AvalonError(409, 'ROOM_EXISTS', `房间 ${existing.roomId} 已存在`);
      }
      const state = createRoomState(customRoomId, { host, config });
      await purgeVoteBlobs(store, customRoomId);
      await store.setJSON(roomKey(customRoomId), state);
      return jsonResponse(
        {
          ok: true,
          roomId: state.roomId,
          state: buildPublicView(state, state.host ?? undefined),
        },
        201
      );
    });
  }

  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = generateRoomId(5);
    const created = await runRoomSerialized(candidate, async () => {
      const existing = await loadRawRoom(store, candidate);
      if (existing) {
        return null;
      }
      const state = createRoomState(candidate, { host, config });
      await purgeVoteBlobs(store, candidate);
      await store.setJSON(roomKey(candidate), state);
      return state;
    });
    if (created) {
      return jsonResponse(
        {
          ok: true,
          roomId: created.roomId,
          state: buildPublicView(created, created.host ?? undefined),
        },
        201
      );
    }
  }

  throw new AvalonError(503, 'ROOM_ALLOCATION_FAILED', '生成随机房间号失败，请重试');
}

async function handleDeleteRoom(store: BlobStore, roomId: string): Promise<Response> {
  return runRoomSerialized(roomId, async () => {
    const existing = await loadRawRoom(store, roomId);
    await purgeRoomBlobs(store, roomId);
    if (!existing) {
      throw new AvalonError(404, 'ROOM_NOT_FOUND', '房间不存在或已被删除');
    }
    return jsonResponse({
      ok: true,
      deleted: true,
      roomId: existing.roomId,
    });
  });
}

async function handleConcurrentVote(
  store: BlobStore,
  roomId: string,
  action: 'vote' | 'quest',
  request: Request
): Promise<Response> {
  const body = await readJsonBody(request);
  const voteBool = action === 'vote' ? parseTeamVote(body) : parseQuestVote(body);
  const cleanPlayer = normalizePlayerName(body.player);

  return runRoomSerialized(roomId, async () => {
    const current = await requireRoom(store, roomId);
    const probe = structuredClone(current);

    if (action === 'vote') {
      submitTeamVote(probe, cleanPlayer, voteBool);
    } else {
      submitQuestVote(probe, cleanPlayer, voteBool);
    }

    const epoch = getVoteEpoch(current);
    if (!epoch) {
      throw new AvalonError(409, 'INVALID_PHASE', '当前阶段无法提交投票');
    }

    const record: BallotRecord = {
      player: cleanPlayer,
      value: voteBool,
      ts: Date.now(),
    };
    await store.setJSON(ballotKey(roomId, epoch, cleanPlayer), record);

    const updated = (await loadRoom(store, roomId)) ?? probe;
    return jsonResponse({
      ok: true,
      state: buildPublicView(updated, cleanPlayer),
    });
  });
}

async function handleStandardAction(
  store: BlobStore,
  roomId: string,
  action: string,
  request: Request
): Promise<Response> {
  const body = await readJsonBody(request);
  return runRoomSerialized(roomId, async () => {
    const current = await requireRoom(store, roomId);
    const state = structuredClone(current);
    const { viewer } = applyRoomAction(state, action, body);
    await store.setJSON(roomKey(roomId), state);
    if (action === 'reset') {
      await purgeVoteBlobs(store, roomId);
    }
    return jsonResponse({
      ok: true,
      state: buildPublicView(state, viewer),
    });
  });
}

export async function onRequest(context: EdgeOneContext): Promise<Response> {
  const { request } = context;
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    const url = new URL(request.url);
    const path = normalizeApiPath(url.pathname);

    if (path === '/api/health') {
      if (request.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...CORS_HEADERS,
          },
        });
      }
      if (request.method === 'GET') {
        return jsonResponse({
          ok: true,
          service: 'avalon-judge',
          timestamp: Date.now(),
          noLongConnections: true,
          authRequired: false,
        });
      }
    }

    if (request.method === 'GET' && path === '/api/docs') {
      return jsonResponse(buildDocsPayload(resolvePublicOrigin(request, url, context.env)));
    }

    const store = getRoomStore();

    if (request.method === 'GET' && path === '/api/rooms') {
      return await handleListRooms(store);
    }

    if (request.method === 'POST' && path === '/api/rooms') {
      return await handleCreateRoom(store, request);
    }

    const deleteRoomMatch = /^\/api\/rooms\/([^/]+)$/.exec(path);
    if (request.method === 'DELETE' && deleteRoomMatch) {
      const roomId = normalizeRoomId(decodeRoomParam(deleteRoomMatch[1]));
      return await handleDeleteRoom(store, roomId);
    }

    const roomMatch =
      /^\/api\/rooms\/([^/]+)\/(state|judge|join|leave|config|start|propose|vote|quest|lady|assassinate|reset|delete)$/.exec(
        path
      );

    if (roomMatch) {
      const roomId = normalizeRoomId(decodeRoomParam(roomMatch[1]));
      const action = roomMatch[2];

      if (action === 'state') {
        if (request.method !== 'GET') {
          throw new AvalonError(405, 'METHOD_NOT_ALLOWED', '不支持的 HTTP 方法');
        }
        const state = await requireRoom(store, roomId);
        const player = url.searchParams.get('player') ?? undefined;
        return jsonResponse({
          ok: true,
          state: buildPublicView(state, player),
        });
      }

      if (action === 'judge') {
        if (request.method !== 'GET') {
          throw new AvalonError(405, 'METHOD_NOT_ALLOWED', '不支持的 HTTP 方法');
        }
        const state = await requireRoom(store, roomId);
        return jsonResponse({
          ok: true,
          state: buildJudgeView(state),
        });
      }

      if (action === 'delete') {
        if (request.method !== 'DELETE' && request.method !== 'POST') {
          throw new AvalonError(405, 'METHOD_NOT_ALLOWED', '不支持的 HTTP 方法');
        }
        return await handleDeleteRoom(store, roomId);
      }

      if (request.method !== 'POST') {
        throw new AvalonError(405, 'METHOD_NOT_ALLOWED', '不支持的 HTTP 方法');
      }

      if (action === 'vote' || action === 'quest') {
        return await handleConcurrentVote(store, roomId, action, request);
      }

      return await handleStandardAction(store, roomId, action, request);
    }

    return jsonResponse({ ok: false, code: 'NOT_FOUND', error: 'API 路径不存在' }, 404);
  } catch (err) {
    return errorResponse(err);
  }
}
