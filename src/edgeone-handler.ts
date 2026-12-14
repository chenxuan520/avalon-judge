import { getStore } from '@edgeone/pages-blob';
import {
  AvalonError,
  assertCanDeleteRoom,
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
  assertRoomPassword,
  buildDocsPayload,
  decodeRoomParam,
  errorResponse,
  extractActorParam,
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
const BLOB_CONCURRENCY = 10;
const FALLBACK_PUBLIC_ORIGIN = 'https://avalon.androidftp.top';
const VALID_HOST_PATTERN = /^[a-z0-9.-]+(:\d{1,5})?$/i;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });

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

/**
 * Encode player names as lowercase UTF-8 hex so `@edgeone/pages-blob` never
 * decodes `%` sequences or splits `/` when constructing COS keys.
 */
function encodePlayerKey(name: string): string {
  const bytes = textEncoder.encode(name);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function decodePlayerKey(hex: string): string | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  try {
    return textDecoder.decode(bytes);
  } catch {
    return null;
  }
}

function ballotKey(roomId: string, epoch: string, playerName: string): string {
  return `${votePrefix(roomId, epoch)}${encodePlayerKey(playerName)}.json`;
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

function isLocalHost(host: string): boolean {
  return /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/i.test(host);
}

function formatOriginFromHost(host: string): string | null {
  const clean = host.trim();
  if (!clean || !VALID_HOST_PATTERN.test(clean) || isInternalGatewayHost(clean)) {
    return null;
  }
  return `${isLocalHost(clean) ? 'http' : 'https'}://${clean}`;
}

function resolvePublicOrigin(request: Request, url: URL, env?: Record<string, string>): string {
  const configured = env?.PUBLIC_ORIGIN?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // Ignore invalid PUBLIC_ORIGIN configuration
    }
  }

  const eoPagesHost = request.headers.get('eo-pages-host');
  if (eoPagesHost) {
    const origin = formatOriginFromHost(eoPagesHost.split(',')[0]);
    if (origin) {
      return origin;
    }
  }

  const urlOrigin = formatOriginFromHost(url.host);
  if (urlOrigin) {
    return urlOrigin;
  }

  return FALLBACK_PUBLIC_ORIGIN;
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

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workerCount = Math.min(limit, items.length);

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        results[index] = await fn(items[index]);
      }
    })
  );
  return results;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidRoomState(value: unknown): value is RoomState {
  if (!isPlainObject(value)) return false;
  return (
    typeof value.roomId === 'string' &&
    value.roomId.length > 0 &&
    typeof value.phase === 'string' &&
    typeof value.createdAt === 'number' &&
    Number.isFinite(value.createdAt) &&
    typeof value.updatedAt === 'number' &&
    Number.isFinite(value.updatedAt) &&
    typeof value.version === 'number' &&
    Number.isFinite(value.version) &&
    Array.isArray(value.players) &&
    Array.isArray(value.questHistory) &&
    Array.isArray(value.proposalHistory) &&
    Array.isArray(value.events) &&
    isPlainObject(value.teamVotes) &&
    isPlainObject(value.questVotes)
  );
}

function isValidBallotRecord(value: unknown): value is BallotRecord {
  return (
    isPlainObject(value) &&
    typeof value.player === 'string' &&
    typeof value.value === 'boolean'
  );
}

async function readJsonBlob<T>(
  store: BlobStore,
  key: string,
  guard: (value: unknown) => value is T
): Promise<T | null> {
  const text = await store.get(key, { type: 'text' });
  if (text === null) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    console.error(`Malformed JSON in blob ${key}:`, err);
    return null;
  }
  if (!guard(parsed)) {
    console.error(`Unexpected shape in blob ${key}`);
    return null;
  }
  return parsed;
}

async function purgeVoteBlobs(store: BlobStore, roomId: string): Promise<void> {
  try {
    const { blobs } = await store.list({ prefix: `${VOTE_PREFIX}${roomId}/` });
    await mapWithConcurrency(blobs, BLOB_CONCURRENCY, (b) =>
      store.delete(b.key).catch(() => undefined)
    );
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
  const state = await readJsonBlob(store, roomKey(roomId), isValidRoomState);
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
  return decodePlayerKey(encoded);
}

async function hydrateVotes(
  store: BlobStore,
  state: RoomState,
  depth = 0
): Promise<RoomState | undefined> {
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

  const rawBallots = await mapWithConcurrency(missingKeys, BLOB_CONCURRENCY, async (key) => {
    try {
      return await readJsonBlob(store, key, isValidBallotRecord);
    } catch (err) {
      console.error(`Failed to read ballot blob ${key}:`, err);
      return null;
    }
  });

  const seatOrder = new Map<string, number>();
  state.players.forEach((p, idx) => seatOrder.set(p.name, idx));

  const validBallots = rawBallots
    .filter((b): b is BallotRecord => b !== null)
    .sort((a, b) => {
      const timeDiff =
        (typeof a.ts === 'number' ? a.ts : 0) - (typeof b.ts === 'number' ? b.ts : 0);
      if (timeDiff !== 0) return timeDiff;
      return (seatOrder.get(a.player) ?? 999) - (seatOrder.get(b.player) ?? 999);
    });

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

  // Unconditionally verify the primary room state has neither been deleted,
  // recreated, nor advanced since our initial read before writing back.
  const latest = await loadRawRoom(store, merged.roomId);
  if (!latest) {
    return undefined;
  }
  if (latest.createdAt !== state.createdAt) {
    return depth < 3 ? hydrateVotes(store, latest, depth + 1) : latest;
  }
  const latestSeq = latest.events[latest.events.length - 1]?.seq ?? 0;
  const startSeq = state.events[state.events.length - 1]?.seq ?? 0;
  if (latest.phase !== state.phase || latestSeq > startSeq || latest.version !== state.version) {
    return depth < 3 ? hydrateVotes(store, latest, depth + 1) : latest;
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
  const roomBlobs = blobs.filter((b) => b.key.endsWith('.json'));
  const rawRooms = await mapWithConcurrency(roomBlobs, BLOB_CONCURRENCY, async (b) => {
    try {
      return await readJsonBlob(store, b.key, isValidRoomState);
    } catch (err) {
      console.error(`Failed to read room blob ${b.key}:`, err);
      return null;
    }
  });

  const expiredIds: string[] = [];
  const active: RoomSummary[] = [];

  for (const room of rawRooms) {
    if (!room) continue;
    if (now - room.updatedAt > ROOM_TTL_MS) {
      expiredIds.push(room.roomId);
    } else {
      active.push(toRoomSummary(room));
    }
  }

  if (expiredIds.length > 0) {
    await mapWithConcurrency(expiredIds, BLOB_CONCURRENCY, (id) => purgeRoomBlobs(store, id));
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
      const state = createRoomState(customRoomId, {
        host,
        password: body.password,
        config,
      });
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
      const state = createRoomState(candidate, {
        host,
        password: body.password,
        config,
      });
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

async function handleDeleteRoom(
  store: BlobStore,
  roomId: string,
  request: Request,
  url: URL
): Promise<Response> {
  return runRoomSerialized(roomId, async () => {
    const existing = await loadRawRoom(store, roomId);
    if (!existing) {
      throw new AvalonError(404, 'ROOM_NOT_FOUND', '房间不存在或已被删除');
    }
    const body =
      request.method === 'GET' || request.method === 'HEAD'
        ? {}
        : await readJsonBody(request);
    assertRoomPassword(existing, request, url, body);
    assertCanDeleteRoom(existing, extractActorParam(url, body));
    // Do not swallow primary roomKey delete errors so callers do not get false 200 OK
    await store.delete(roomKey(roomId));
    await purgeVoteBlobs(store, roomId);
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
  request: Request,
  url: URL
): Promise<Response> {
  return runRoomSerialized(roomId, async () => {
    const current = await requireRoom(store, roomId);
    const body = await readJsonBody(request);
    assertRoomPassword(current, request, url, body);
    const voteBool = action === 'vote' ? parseTeamVote(body) : parseQuestVote(body);
    const cleanPlayer = normalizePlayerName(body.player);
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

    const key = ballotKey(roomId, epoch, cleanPlayer);
    const record: BallotRecord = {
      player: cleanPlayer,
      value: voteBool,
      ts: Date.now(),
    };
    await store.setJSON(key, record);

    const updated = await loadRoom(store, roomId);
    if (!updated) {
      await store.delete(key).catch(() => undefined);
      throw new AvalonError(404, 'ROOM_NOT_FOUND', '房间不存在或已过期');
    }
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
  request: Request,
  url: URL
): Promise<Response> {
  return runRoomSerialized(roomId, async () => {
    const current = await requireRoom(store, roomId);
    const state = structuredClone(current);
    const body = await readJsonBody(request);
    assertRoomPassword(state, request, url, body);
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
      return await handleDeleteRoom(store, roomId, request, url);
    }

    const roomMatch =
      /^\/api\/rooms\/([^/]+)\/(state|judge|join|leave|kick|config|start|propose|vote|quest|lady|assassinate|reset|delete)$/.exec(
        path
      );

    if (roomMatch) {
      const roomId = normalizeRoomId(decodeRoomParam(roomMatch[1]));
      const action = roomMatch[2];

      if (action === 'state') {
        if (request.method !== 'GET') {
          throw new AvalonError(405, 'METHOD_NOT_ALLOWED', '不支持的 HTTP 方法');
        }
        return await runRoomSerialized(roomId, async () => {
          const state = await requireRoom(store, roomId);
          assertRoomPassword(state, request, url);
          const player = url.searchParams.get('player') ?? undefined;
          return jsonResponse({
            ok: true,
            state: buildPublicView(state, player),
          });
        });
      }

      if (action === 'judge') {
        if (request.method !== 'GET') {
          throw new AvalonError(405, 'METHOD_NOT_ALLOWED', '不支持的 HTTP 方法');
        }
        return await runRoomSerialized(roomId, async () => {
          const state = await requireRoom(store, roomId);
          assertRoomPassword(state, request, url);
          return jsonResponse({
            ok: true,
            state: buildJudgeView(state),
          });
        });
      }

      if (action === 'delete') {
        if (request.method !== 'DELETE' && request.method !== 'POST') {
          throw new AvalonError(405, 'METHOD_NOT_ALLOWED', '不支持的 HTTP 方法');
        }
        return await handleDeleteRoom(store, roomId, request, url);
      }

      if (request.method !== 'POST') {
        throw new AvalonError(405, 'METHOD_NOT_ALLOWED', '不支持的 HTTP 方法');
      }

      if (action === 'vote' || action === 'quest') {
        return await handleConcurrentVote(store, roomId, action, request, url);
      }

      return await handleStandardAction(store, roomId, action, request, url);
    }

    return jsonResponse({ ok: false, code: 'NOT_FOUND', error: 'API 路径不存在' }, 404);
  } catch (err) {
    return errorResponse(err);
  }
}
