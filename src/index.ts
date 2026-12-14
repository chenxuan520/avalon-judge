import { DurableObject } from 'cloudflare:workers';
import {
  AvalonError,
  assertCanDeleteRoom,
  buildJudgeView,
  buildPublicView,
  createRoomState,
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
  readJsonBody,
  toRoomSummary,
  type RoomSummary,
} from './http-shared';

export interface Env {
  AVALON_ROOMS: DurableObjectNamespace<AvalonRoom>;
  ROOM_REGISTRY: DurableObjectNamespace<RoomRegistry>;
  ASSETS: Fetcher;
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
          const state = createRoomState(roomId, {
            host,
            password: body.password,
            config,
          });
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
          assertRoomPassword(state, request, url);
          const player = url.searchParams.get('player') ?? undefined;
          return jsonResponse({
            ok: true,
            state: buildPublicView(state, player),
          });
        }

        if (request.method === 'GET' && path === '/judge') {
          const state = await this.requireState();
          assertRoomPassword(state, request, url);
          return jsonResponse({
            ok: true,
            state: buildJudgeView(state),
          });
        }

        if ((request.method === 'DELETE' || request.method === 'POST') && path === '/delete') {
          const existing = await this.getState();
          if (!existing) {
            throw new AvalonError(404, 'ROOM_NOT_FOUND', '房间不存在或已被删除');
          }
          const body = await readJsonBody(request);
          assertRoomPassword(existing, request, url, body);
          assertCanDeleteRoom(existing, extractActorParam(url, body));
          const targetRoomId = existing.roomId ?? url.searchParams.get('roomId') ?? null;
          await this.purgeState(targetRoomId);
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
        assertRoomPassword(state, request, url, body);
        const action = path.startsWith('/') ? path.slice(1) : path;
        const { viewer } = applyRoomAction(state, action, body);
        await this.saveState(state);
        return jsonResponse({
          ok: true,
          state: buildPublicView(state, viewer),
        });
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
      const forwardUrl = new URL('http://room/delete');
      forwardUrl.search = url.search;
      forwardUrl.searchParams.set('roomId', roomId);
      return await stub.fetch(forwardUrl.toString(), {
        method: 'DELETE',
        headers: request.headers,
        body: request.body ?? undefined,
      });
    }

    const roomMatch = /^\/api\/rooms\/([^/]+)\/(state|judge|join|leave|kick|config|start|propose|vote|quest|lady|assassinate|reset|delete)$/.exec(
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
