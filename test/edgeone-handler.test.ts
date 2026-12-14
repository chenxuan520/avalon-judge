import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomState } from '../src/avalon';

interface HookArgs {
  key: string;
  value?: string;
}

class MockBlobStore {
  data = new Map<string, string>();
  beforeGet?: (args: HookArgs, store: MockBlobStore) => Promise<void> | void;
  beforeSet?: (args: HookArgs, store: MockBlobStore) => Promise<void> | void;
  beforeDelete?: (args: HookArgs, store: MockBlobStore) => Promise<void> | void;
  lastConsistencyOptions: Array<string | undefined> = [];

  private normalizeCosKey(rawKey: string): string {
    try {
      return decodeURIComponent(rawKey);
    } catch {
      return rawKey;
    }
  }

  async set(key: string, value: string): Promise<void> {
    if (this.beforeSet) {
      await this.beforeSet({ key, value }, this);
    }
    this.data.set(this.normalizeCosKey(key), value);
  }

  async setJSON(key: string, value: unknown): Promise<void> {
    await this.set(key, JSON.stringify(value));
  }

  async get(
    key: string,
    options?: { type?: 'text' | 'json'; consistency?: 'strong' | 'eventual' }
  ): Promise<unknown> {
    if (this.beforeGet) {
      await this.beforeGet({ key }, this);
    }
    const raw = this.data.get(this.normalizeCosKey(key));
    if (raw === undefined) {
      return null;
    }
    if (options?.type === 'json') {
      return JSON.parse(raw);
    }
    return raw;
  }

  async delete(key: string): Promise<void> {
    if (this.beforeDelete) {
      await this.beforeDelete({ key }, this);
    }
    this.data.delete(this.normalizeCosKey(key));
  }

  async list(options?: { prefix?: string }): Promise<{ blobs: Array<{ key: string; etag: string }>; directories: string[] }> {
    const prefix = options?.prefix ?? '';
    const blobs: Array<{ key: string; etag: string }> = [];
    for (const key of this.data.keys()) {
      if (key.startsWith(prefix)) {
        blobs.push({ key, etag: `"etag-${key}"` });
      }
    }
    blobs.sort((a, b) => a.key.localeCompare(b.key));
    return { blobs, directories: [] };
  }
}

let activeStore = new MockBlobStore();

vi.mock('@edgeone/pages-blob', () => ({
  getStore: vi.fn((opts: string | { name: string; consistency?: string }) => {
    const consistency = typeof opts === 'string' ? undefined : opts.consistency;
    activeStore.lastConsistencyOptions.push(consistency);
    return activeStore;
  }),
}));

import { onRequest } from '../src/edgeone-handler';

async function callApi(
  urlPath: string,
  options?: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
    env?: Record<string, string>;
  }
) {
  const fullUrl = urlPath.startsWith('http')
    ? urlPath
    : `https://pages-pro-54-f7b4.pages-scf-gz-pro.qcloudteo.com${urlPath}`;
  const req = new Request(fullUrl, {
    method: options?.method ?? 'GET',
    headers: {
      ...(options?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options?.headers ?? {}),
    },
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await onRequest({ request: req, env: options?.env });
  const text = await res.text();
  let json: Record<string, any> | null = null;
  try {
    json = JSON.parse(text) as Record<string, any>;
  } catch {
    json = null;
  }
  return { res, text, json };
}

async function createFivePlayerStartedRoom(players: string[], seed = 'unit-seed') {
  const created = await callApi('/api/rooms', {
    method: 'POST',
    body: { host: players[0] },
  });
  expect(created.res.status).toBe(201);
  const roomId = created.json!.roomId as string;

  for (const p of players.slice(1)) {
    const joined = await callApi(`/api/rooms/${roomId}/join`, {
      method: 'POST',
      body: { player: p },
    });
    expect(joined.res.status).toBe(200);
  }

  const started = await callApi(`/api/rooms/${roomId}/start`, {
    method: 'POST',
    body: { player: players[0], seed },
  });
  expect(started.res.status).toBe(200);
  return { roomId, state: started.json!.state };
}

describe('EdgeOne handler & Blob concurrency', () => {
  beforeEach(() => {
    activeStore = new MockBlobStore();
  });

  it('always requests strong consistency on Blob store', async () => {
    await callApi('/api/rooms');
    expect(activeStore.lastConsistencyOptions).toEqual(['strong']);
  });

  it('handles player names containing %, %20, and / cleanly without soft-locking ballots', async () => {
    const players = ['100%', 'A%20B', 'P/3', '玩家4', '玩家5'];
    const { roomId, state } = await createFivePlayerStartedRoom(players, 'pct-seed');

    const proposed = await callApi(`/api/rooms/${roomId}/propose`, {
      method: 'POST',
      body: { player: state.currentLeader, team: ['100%', 'A%20B'] },
    });
    expect(proposed.res.status).toBe(200);

    // Concurrent votes across containers simulated by calling ballot + state hydration
    for (const p of players) {
      const voted = await callApi(`/api/rooms/${roomId}/vote`, {
        method: 'POST',
        body: { player: p, approve: true },
      });
      expect(voted.res.status).toBe(200);
    }

    const afterVotes = await callApi(`/api/rooms/${roomId}/state?player=${encodeURIComponent('100%')}`);
    expect(afterVotes.res.status).toBe(200);
    expect(afterVotes.json!.state.phase).toBe('quest_vote');

    // Also test quest votes by 100% and A%20B
    for (const member of ['100%', 'A%20B']) {
      const q = await callApi(`/api/rooms/${roomId}/quest`, {
        method: 'POST',
        body: { player: member, success: true },
      });
      expect(q.res.status).toBe(200);
    }
    const afterQuest = await callApi(`/api/rooms/${roomId}/state`);
    expect(afterQuest.json!.state.questHistory).toHaveLength(1);
    expect(afterQuest.json!.state.questHistory[0].passed).toBe(true);
  });

  it('does not resurrect a deleted room when hydrateVotes reloads before saving', async () => {
    const players = ['P1', 'P2', 'P3', 'P4', 'P5'];
    const { roomId, state } = await createFivePlayerStartedRoom(players);
    await callApi(`/api/rooms/${roomId}/propose`, {
      method: 'POST',
      body: { player: state.currentLeader, team: ['P1', 'P2'] },
    });

    // Simulate a ballot left from another container without yet writing rooms/<id>.json
    const raw = JSON.parse(activeStore.data.get(`rooms/${roomId}.json`)!) as RoomState;
    const seq = raw.events[raw.events.length - 1].seq;
    const epoch = `${raw.createdAt}-${raw.phase}-${seq}`;
    const encoder = new TextEncoder();
    const p1Hex = Array.from(encoder.encode('P1'), (b) => b.toString(16).padStart(2, '0')).join('');
    await activeStore.setJSON(`votes/${roomId}/${epoch}/${p1Hex}.json`, {
      player: 'P1',
      value: true,
      ts: Date.now(),
    });

    // Delete primary room during hydrateVotes' pre-write verification check
    let roomReads = 0;
    activeStore.beforeGet = ({ key }) => {
      if (key === `rooms/${roomId}.json`) {
        roomReads += 1;
        if (roomReads === 2) {
          activeStore.data.delete(`rooms/${roomId}.json`);
        }
      }
    };

    const res = await callApi(`/api/rooms/${roomId}/state`);
    expect(res.res.status).toBe(404);
    expect(res.json!.code).toBe('ROOM_NOT_FOUND');
    expect(activeStore.data.has(`rooms/${roomId}.json`)).toBe(false);
  });

  it('does not overwrite a recreated room with same roomId during hydrateVotes', async () => {
    const players = ['P1', 'P2', 'P3', 'P4', 'P5'];
    const { roomId, state } = await createFivePlayerStartedRoom(players);
    await callApi(`/api/rooms/${roomId}/propose`, {
      method: 'POST',
      body: { player: state.currentLeader, team: ['P1', 'P2'] },
    });

    const oldRaw = JSON.parse(activeStore.data.get(`rooms/${roomId}.json`)!) as RoomState;
    const seq = oldRaw.events[oldRaw.events.length - 1].seq;
    const epoch = `${oldRaw.createdAt}-${oldRaw.phase}-${seq}`;
    const encoder = new TextEncoder();
    const p1Hex = Array.from(encoder.encode('P1'), (b) => b.toString(16).padStart(2, '0')).join('');
    await activeStore.setJSON(`votes/${roomId}/${epoch}/${p1Hex}.json`, {
      player: 'P1',
      value: true,
      ts: Date.now(),
    });

    const recreatedCreatedAt = oldRaw.createdAt + 50000;
    let roomReads = 0;
    activeStore.beforeGet = ({ key }) => {
      if (key === `rooms/${roomId}.json`) {
        roomReads += 1;
        if (roomReads === 2) {
          const newRoom: RoomState = {
            ...structuredClone(oldRaw),
            createdAt: recreatedCreatedAt,
            updatedAt: recreatedCreatedAt,
            version: 1,
            phase: 'lobby',
            players: [{ name: 'NEW_HOST', seat: 0, role: null, alignment: null }],
            teamVotes: {},
            questVotes: {},
            events: [{ seq: 1, type: 'room_created', message: 'new', timestamp: recreatedCreatedAt }],
          };
          activeStore.data.set(`rooms/${roomId}.json`, JSON.stringify(newRoom));
        }
      }
    };

    const res = await callApi(`/api/rooms/${roomId}/state`);
    expect(res.res.status).toBe(200);
    expect(res.json!.state.phase).toBe('lobby');
    expect(res.json!.state.players.map((p: { name: string }) => p.name)).toEqual(['NEW_HOST']);

    const storedAfter = JSON.parse(activeStore.data.get(`rooms/${roomId}.json`)!) as RoomState;
    expect(storedAfter.createdAt).toBe(recreatedCreatedAt);
    expect(storedAfter.phase).toBe('lobby');
  });

  it('merges disjoint concurrent votes across containers without losing earlier votes', async () => {
    const players = ['P1', 'P2', 'P3', 'P4', 'P5'];
    const { roomId, state } = await createFivePlayerStartedRoom(players);
    await callApi(`/api/rooms/${roomId}/propose`, {
      method: 'POST',
      body: { player: state.currentLeader, team: ['P1', 'P2'] },
    });

    const baseRaw = JSON.parse(activeStore.data.get(`rooms/${roomId}.json`)!) as RoomState;
    const seq = baseRaw.events[baseRaw.events.length - 1].seq;
    const epoch = `${baseRaw.createdAt}-${baseRaw.phase}-${seq}`;
    const encoder = new TextEncoder();
    const hex = (name: string) =>
      Array.from(encoder.encode(name), (b) => b.toString(16).padStart(2, '0')).join('');

    // Container B writes P2 ballot first
    await activeStore.setJSON(`votes/${roomId}/${epoch}/${hex('P2')}.json`, {
      player: 'P2',
      value: true,
      ts: Date.now(),
    });

    // Between initial read and pre-write check, Container A bumps version with P1's vote
    let roomReads = 0;
    activeStore.beforeGet = ({ key }) => {
      if (key === `rooms/${roomId}.json`) {
        roomReads += 1;
        if (roomReads === 2) {
          const bumped: RoomState = {
            ...structuredClone(baseRaw),
            version: baseRaw.version + 1,
            updatedAt: baseRaw.updatedAt + 10,
            teamVotes: { P1: false },
          };
          activeStore.data.set(`rooms/${roomId}.json`, JSON.stringify(bumped));
        }
      }
    };

    const res = await callApi(`/api/rooms/${roomId}/state`);
    expect(res.res.status).toBe(200);
    const storedAfter = JSON.parse(activeStore.data.get(`rooms/${roomId}.json`)!) as RoomState;
    expect(storedAfter.teamVotes).toEqual({ P1: false, P2: true });
  });

  it('cleans up newly written ballot and returns 404 if room is deleted during vote', async () => {
    const players = ['P1', 'P2', 'P3', 'P4', 'P5'];
    const { roomId, state } = await createFivePlayerStartedRoom(players);
    await callApi(`/api/rooms/${roomId}/propose`, {
      method: 'POST',
      body: { player: state.currentLeader, team: ['P1', 'P2'] },
    });

    // When ballot blob is written, simulate concurrent DELETE removing rooms/<roomId>.json
    activeStore.beforeSet = ({ key }) => {
      if (key.startsWith(`votes/${roomId}/`)) {
        activeStore.data.delete(`rooms/${roomId}.json`);
      }
    };

    const res = await callApi(`/api/rooms/${roomId}/vote`, {
      method: 'POST',
      body: { player: 'P1', approve: true },
    });
    expect(res.res.status).toBe(404);
    expect(res.json!.code).toBe('ROOM_NOT_FOUND');

    const remainingBallots = await activeStore.list({ prefix: `votes/${roomId}/` });
    expect(remainingBallots.blobs).toHaveLength(0);
  });

  it('ignores malformed room and ballot JSON blobs cleanly without bricking endpoints', async () => {
    const created = await callApi('/api/rooms', {
      method: 'POST',
      body: { host: 'HostA' },
    });
    const roomId = created.json!.roomId as string;

    // Corrupt room entry + partial room object
    activeStore.data.set('rooms/CORRUPT1.json', '{not valid json');
    activeStore.data.set('rooms/PARTIAL2.json', JSON.stringify({ roomId: 'PARTIAL2' }));

    const listRes = await callApi('/api/rooms');
    expect(listRes.res.status).toBe(200);
    expect(listRes.json!.rooms).toHaveLength(1);
    expect(listRes.json!.rooms[0].roomId).toBe(roomId);

    // Join 5, start, propose, and inject a corrupt ballot blob
    for (const p of ['P2', 'P3', 'P4', 'P5']) {
      await callApi(`/api/rooms/${roomId}/join`, { method: 'POST', body: { player: p } });
    }
    const started = await callApi(`/api/rooms/${roomId}/start`, { method: 'POST', body: { player: 'HostA', seed: 'c1' } });
    await callApi(`/api/rooms/${roomId}/propose`, {
      method: 'POST',
      body: { player: started.json!.state.currentLeader, team: ['HostA', 'P2'] },
    });

    const raw = JSON.parse(activeStore.data.get(`rooms/${roomId}.json`)!) as RoomState;
    const seq = raw.events[raw.events.length - 1].seq;
    const epoch = `${raw.createdAt}-${raw.phase}-${seq}`;
    activeStore.data.set(`votes/${roomId}/${epoch}/deadbeef.json`, '{corrupt ballot');

    const stateRes = await callApi(`/api/rooms/${roomId}/state`);
    expect(stateRes.res.status).toBe(200);
    expect(stateRes.json!.state.phase).toBe('team_vote');
  });

  it('hardens resolvePublicOrigin against spoofed headers and honors eo-pages-host', async () => {
    const spoofed = await callApi('/api/docs', {
      headers: {
        'X-Forwarded-Host': 'evil.example',
        'X-Forwarded-Proto': 'javascript',
        Origin: 'https://attacker.example',
        Referer: 'https://attacker.example/path',
      },
    });
    expect(spoofed.res.status).toBe(200);
    expect(spoofed.json!.baseUrl).toBe('https://avalon.androidftp.top');

    const withEoHost = await callApi('/api/docs', {
      headers: {
        'eo-pages-host': 'avalon.androidftp.top',
        'X-Forwarded-Host': 'evil.example',
      },
    });
    expect(withEoHost.res.status).toBe(200);
    expect(withEoHost.json!.baseUrl).toBe('https://avalon.androidftp.top');

    const withCustomPublicOrigin = await callApi('/api/docs', {
      env: { PUBLIC_ORIGIN: 'https://custom.example.com/some/path' },
    });
    expect(withCustomPublicOrigin.json!.baseUrl).toBe('https://custom.example.com');
  });

  it('enforces HEAD/CORS parity, 404 before 400 on missing room, safe 500s, and delete failures', async () => {
    const headHealth = await callApi('/api/health', { method: 'HEAD' });
    expect(headHealth.res.status).toBe(200);
    expect(headHealth.text).toBe('');
    expect(headHealth.res.headers.get('access-control-allow-methods')).toContain('HEAD');

    const missingVote = await callApi('/api/rooms/NOPE99/vote', {
      method: 'POST',
      body: {},
    });
    expect(missingVote.res.status).toBe(404);
    expect(missingVote.json!.code).toBe('ROOM_NOT_FOUND');

    // Unexpected storage failure returns sanitized 500 without leaking COS domain/details
    activeStore.beforeGet = () => {
      throw new Error('PagesBlob: COS returned 500: https://internal-secret.blob-nocache.edgeone.site');
    };
    const internalErr = await callApi('/api/rooms/ABC12/state');
    expect(internalErr.res.status).toBe(500);
    expect(internalErr.json!.code).toBe('INTERNAL_ERROR');
    expect(internalErr.json!.error).toBe('服务器内部错误');
    expect(internalErr.text).not.toContain('blob-nocache');

    // Primary roomKey delete failure returns 500 rather than false 200 deleted:true
    activeStore = new MockBlobStore();
    const created = await callApi('/api/rooms', { method: 'POST', body: { host: 'H1' } });
    const roomId = created.json!.roomId as string;
    activeStore.beforeDelete = ({ key }) => {
      if (key === `rooms/${roomId}.json`) {
        throw new Error('Simulated COS delete failure');
      }
    };
    const failedDel = await callApi(`/api/rooms/${roomId}?player=H1`, { method: 'DELETE' });
    expect(failedDel.res.status).toBe(500);
    expect(failedDel.json!.error).toBe('服务器内部错误');
  });

  it('rejects duplicate player names with 409 DUPLICATE_PLAYER_NAME and keeps simultaneous blind voting sealed until all vote', async () => {
    const created = await callApi('/api/rooms', {
      method: 'POST',
      body: { host: 'Alice' },
    });
    expect(created.res.status).toBe(201);
    const roomId = created.json!.roomId as string;

    for (const dup of ['Alice', 'alice', 'Ａｌｉｃｅ', 'Alice\u200B']) {
      const rej = await callApi(`/api/rooms/${roomId}/join`, {
        method: 'POST',
        body: { player: dup },
      });
      expect(rej.res.status).toBe(409);
      expect(rej.json!.code).toBe('DUPLICATE_PLAYER_NAME');
    }

    // Add 4 more distinct players and test leave/rejoin
    for (const p of ['P2', 'P3', 'P4', 'P5']) {
      const ok = await callApi(`/api/rooms/${roomId}/join`, { method: 'POST', body: { player: p } });
      expect(ok.res.status).toBe(200);
    }
    const left = await callApi(`/api/rooms/${roomId}/leave`, {
      method: 'POST',
      body: { player: 'Alice' },
    });
    expect(left.res.status).toBe(200);
    expect(left.json!.state.host).toBe('P2');
    const rejoined = await callApi(`/api/rooms/${roomId}/join`, {
      method: 'POST',
      body: { player: 'Alice' },
    });
    expect(rejoined.res.status).toBe(200);

    // Original host Alice transferred host to P2 on leave, so P2 starts (Alice gets 403)
    const oldHostStart = await callApi(`/api/rooms/${roomId}/start`, {
      method: 'POST',
      body: { player: 'Alice', seed: 'blind-http' },
    });
    expect(oldHostStart.res.status).toBe(403);
    expect(oldHostStart.json!.code).toBe('NOT_HOST');

    const started = await callApi(`/api/rooms/${roomId}/start`, {
      method: 'POST',
      body: { player: 'P2', seed: 'blind-http' },
    });
    expect(started.res.status).toBe(200);
    await callApi(`/api/rooms/${roomId}/propose`, {
      method: 'POST',
      body: { player: started.json!.state.currentLeader, team: ['Alice', 'P2'] },
    });

    // P2 casts 1st vote (approve = true)
    const vote1 = await callApi(`/api/rooms/${roomId}/vote`, {
      method: 'POST',
      body: { player: 'P2', approve: true },
    });
    expect(vote1.res.status).toBe(200);
    expect(vote1.json!.state.phase).toBe('team_vote');
    expect(vote1.json!.state.proposalHistory).toHaveLength(0);
    expect(vote1.json!.state.privateView?.myTeamVote).toBe(true);

    // Unvoted player P3 checks state: must NOT see P2's vote choice
    const stateP3 = await callApi(`/api/rooms/${roomId}/state?player=P3`);
    expect(stateP3.res.status).toBe(200);
    expect(stateP3.json!.state.phase).toBe('team_vote');
    expect(stateP3.json!.state.proposalHistory).toHaveLength(0);
    expect(stateP3.json!.state.teamVoteProgress.votedCount).toBe(1);
    expect(stateP3.json!.state.privateView?.myTeamVote).toBeNull();

    // Remaining 4 players vote false -> reveals all 5 votes simultaneously and rejects
    for (const p of ['P3', 'P4', 'P5', 'Alice']) {
      const v = await callApi(`/api/rooms/${roomId}/vote`, {
        method: 'POST',
        body: { player: p, approve: false },
      });
      expect(v.res.status).toBe(200);
    }
    const afterAll = await callApi(`/api/rooms/${roomId}/state?player=Alice`);
    expect(afterAll.json!.state.phase).toBe('team_select');
    expect(afterAll.json!.state.proposalHistory).toHaveLength(1);
    expect(afterAll.json!.state.proposalHistory[0].votes).toEqual({
      P2: true,
      P3: false,
      P4: false,
      P5: false,
      Alice: false,
    });
  });

  it('enforces optional Unicode room password, host-only start/kick/reset/delete, finished leave, and autoStart purge', async () => {
    const preflight = await callApi('/api/rooms', { method: 'OPTIONS' });
    expect(preflight.res.status).toBe(204);
    expect(preflight.res.headers.get('access-control-allow-headers')).toContain('X-Room-Password-Encoded');

    const pw = '密语#2026';
    const encodedHeaders = {
      'X-Room-Password': encodeURIComponent(pw),
      'X-Room-Password-Encoded': '1',
    };

    const tooLongPw = await callApi('/api/rooms', {
      method: 'POST',
      body: { host: 'Host1', password: 'p'.repeat(25) },
    });
    expect(tooLongPw.res.status).toBe(400);
    expect(tooLongPw.json!.code).toBe('INVALID_ROOM_PASSWORD');

    const created = await callApi('/api/rooms', {
      method: 'POST',
      body: { host: 'Host1', password: pw },
    });
    expect(created.res.status).toBe(201);
    expect(created.json!.state.hasPassword).toBe(true);
    expect(created.text).not.toContain(pw);
    const roomId = created.json!.roomId as string;

    // Room list exposes hasPassword=true and never leaks plaintext password
    const listRes = await callApi('/api/rooms');
    const summary = (listRes.json!.rooms as Array<{ roomId: string; hasPassword: boolean }>).find(
      (r) => r.roomId === roomId
    );
    expect(summary?.hasPassword).toBe(true);
    expect(listRes.text).not.toContain(pw);

    // Missing or wrong password denied across endpoints
    const missingState = await callApi(`/api/rooms/${roomId}/state`);
    expect(missingState.res.status).toBe(403);
    expect(missingState.json!.code).toBe('ROOM_PASSWORD_REQUIRED');

    const wrongJudge = await callApi(`/api/rooms/${roomId}/judge`, {
      headers: { 'X-Room-Password': 'wrong' },
    });
    expect(wrongJudge.res.status).toBe(403);
    expect(wrongJudge.json!.code).toBe('INVALID_PASSWORD');

    const wrongJoin = await callApi(`/api/rooms/${roomId}/join`, {
      method: 'POST',
      body: { player: 'P2', password: 'wrong' },
    });
    expect(wrongJoin.res.status).toBe(403);
    expect(wrongJoin.json!.code).toBe('INVALID_PASSWORD');

    const wrongDel = await callApi(`/api/rooms/${roomId}?player=Host1`, {
      method: 'DELETE',
    });
    expect(wrongDel.res.status).toBe(403);
    expect(wrongDel.json!.code).toBe('ROOM_PASSWORD_REQUIRED');
    expect(activeStore.data.has(`rooms/${roomId}.json`)).toBe(true);

    // Valid Unicode password header works; join 5 players + extra target to kick
    for (const p of ['P2', 'P3', 'P4', 'P5', 'KickMe']) {
      const joined = await callApi(`/api/rooms/${roomId}/join`, {
        method: 'POST',
        headers: encodedHeaders,
        body: { player: p },
      });
      expect(joined.res.status).toBe(200);
    }

    // Host-only kick
    const nonHostKick = await callApi(`/api/rooms/${roomId}/kick`, {
      method: 'POST',
      headers: encodedHeaders,
      body: { player: 'P2', target: 'KickMe' },
    });
    expect(nonHostKick.res.status).toBe(403);
    expect(nonHostKick.json!.code).toBe('NOT_HOST');

    const hostKick = await callApi(`/api/rooms/${roomId}/kick`, {
      method: 'POST',
      headers: encodedHeaders,
      body: { player: 'Host1', target: 'KickMe' },
    });
    expect(hostKick.res.status).toBe(200);
    expect(hostKick.json!.state.playerCount).toBe(5);

    // Host-only start & delete
    const nonHostStart = await callApi(`/api/rooms/${roomId}/start`, {
      method: 'POST',
      headers: encodedHeaders,
      body: { player: 'P2', seed: 'pw-seed-1' },
    });
    expect(nonHostStart.res.status).toBe(403);
    expect(nonHostStart.json!.code).toBe('NOT_HOST');

    const nonHostDelete = await callApi(
      `/api/rooms/${roomId}?player=P2&password=${encodeURIComponent(pw)}`,
      { method: 'DELETE' }
    );
    expect(nonHostDelete.res.status).toBe(403);
    expect(nonHostDelete.json!.code).toBe('NOT_HOST');
    expect(activeStore.data.has(`rooms/${roomId}.json`)).toBe(true);

    const started = await callApi(`/api/rooms/${roomId}/start`, {
      method: 'POST',
      headers: encodedHeaders,
      body: { player: 'Host1', seed: 'pw-seed-1' },
    });
    expect(started.res.status).toBe(200);

    // Play 3 failed quests to reach finished
    const judge = await callApi(`/api/rooms/${roomId}/judge`, { headers: encodedHeaders });
    expect(judge.res.status).toBe(200);
    expect(judge.text).not.toContain(pw);
    const roles = judge.json!.state.allRoles as Array<{ name: string; alignment: string }>;
    const evil = roles.filter((r) => r.alignment === 'evil').map((r) => r.name);
    const good = roles.filter((r) => r.alignment === 'good').map((r) => r.name);
    let state = started.json!.state;
    for (const qSize of [2, 3, 2]) {
      const team = [evil[0], ...good.slice(0, qSize - 1)];
      await callApi(`/api/rooms/${roomId}/propose`, {
        method: 'POST',
        headers: encodedHeaders,
        body: { player: state.currentLeader, team },
      });
      for (const p of state.players) {
        await callApi(`/api/rooms/${roomId}/vote`, {
          method: 'POST',
          headers: encodedHeaders,
          body: { player: p.name, approve: true },
        });
      }
      const resQ1 = await callApi(`/api/rooms/${roomId}/quest`, {
        method: 'POST',
        headers: encodedHeaders,
        body: { player: evil[0], success: false },
      });
      state = resQ1.json!.state;
      for (const g of good.slice(0, qSize - 1)) {
        const resQ = await callApi(`/api/rooms/${roomId}/quest`, {
          method: 'POST',
          headers: encodedHeaders,
          body: { player: g, success: true },
        });
        state = resQ.json!.state;
      }
    }
    expect(state.phase).toBe('finished');

    // Host autoStart resets directly into Game 2 and preserves password
    const autoStarted = await callApi(`/api/rooms/${roomId}/reset`, {
      method: 'POST',
      headers: encodedHeaders,
      body: { player: 'Host1', autoStart: true, seed: 'pw-seed-2' },
    });
    expect(autoStarted.res.status).toBe(200);
    expect(autoStarted.json!.state.phase).toBe('team_select');
    expect(autoStarted.json!.state.hasPassword).toBe(true);
    expect(autoStarted.text).not.toContain(pw);

    // Host dissolves room cleanly with valid password
    const hostDel = await callApi(`/api/rooms/${roomId}?player=Host1`, {
      method: 'DELETE',
      headers: encodedHeaders,
    });
    expect(hostDel.res.status).toBe(200);
    expect(hostDel.json!.deleted).toBe(true);
    expect(activeStore.data.has(`rooms/${roomId}.json`)).toBe(false);
  });
});
