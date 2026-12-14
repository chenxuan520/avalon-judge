// src/edgeone-handler.ts
import { getStore } from "@edgeone/pages-blob";

// src/avalon.ts
var AvalonError = class extends Error {
  status;
  code;
  constructor(status, code, message) {
    super(message);
    this.name = "AvalonError";
    this.status = status;
    this.code = code;
  }
};
var QUEST_TEAM_SIZES = {
  5: [2, 3, 2, 3, 3],
  6: [2, 3, 4, 3, 4],
  7: [2, 3, 3, 4, 4],
  8: [3, 4, 4, 5, 5],
  9: [3, 4, 4, 5, 5],
  10: [3, 4, 4, 5, 5]
};
var EVIL_COUNTS = {
  5: 2,
  6: 2,
  7: 3,
  8: 3,
  9: 3,
  10: 4
};
var ROLE_INFO = {
  merlin: {
    role: "merlin",
    name: "\u6885\u6797",
    alignment: "good",
    alignmentName: "\u597D\u4EBA\u9635\u8425",
    description: "\u4F60\u77E5\u9053\u9664\u83AB\u5FB7\u96F7\u5FB7\u4E4B\u5916\u7684\u6240\u6709\u574F\u4EBA\u8EAB\u4EFD\uFF0C\u4F46\u5FC5\u987B\u9690\u85CF\u81EA\u5DF1\uFF0C\u907F\u514D\u5728\u597D\u4EBA\u80DC\u5229\u540E\u88AB\u523A\u5BA2\u523A\u6740\u3002",
    nightVision: "\u53EF\u89C1\u523A\u5BA2\u3001\u83AB\u7518\u5A1C\u3001\u5965\u4F2F\u4F26\u3001\u722A\u7259\uFF08\u770B\u4E0D\u5230\u83AB\u5FB7\u96F7\u5FB7\uFF09",
    seenBy: "\u6D3E\u897F\u7EF4\u5C14\uFF08\u4E0E\u83AB\u7518\u5A1C\u4E00\u540C\u4F5C\u4E3A\u5019\u9009\u51FA\u73B0\uFF09"
  },
  percival: {
    role: "percival",
    name: "\u6D3E\u897F\u7EF4\u5C14",
    alignment: "good",
    alignmentName: "\u597D\u4EBA\u9635\u8425",
    description: "\u4F60\u80FD\u770B\u5230\u6885\u6797\u4E0E\u83AB\u7518\u5A1C\uFF0C\u4F46\u65E0\u6CD5\u5206\u8FA8\u8C01\u662F\u771F\u6B63\u7684\u6885\u6797\uFF0C\u9700\u8981\u901A\u8FC7\u53D1\u8A00\u5224\u65AD\u5E76\u4FDD\u62A4\u771F\u6885\u6797\u3002",
    nightVision: "\u53EF\u89C1\u6885\u6797\u4E0E\u83AB\u7518\u5A1C\uFF08\u6309\u5EA7\u4F4D\u6392\u5E8F\u5C55\u793A\uFF0C\u4E0D\u533A\u5206\u771F\u5047\uFF09",
    seenBy: "\u65E0\u73A9\u5BB6\u53EF\u5728\u591C\u95F4\u770B\u5230\u4F60"
  },
  servant: {
    role: "servant",
    name: "\u4E9A\u745F\u7684\u5FE0\u81E3",
    alignment: "good",
    alignmentName: "\u597D\u4EBA\u9635\u8425",
    description: "\u6CA1\u6709\u7279\u6B8A\u591C\u95F4\u89C6\u91CE\uFF0C\u901A\u8FC7\u6295\u7968\u4E0E\u53D1\u8A00\u5BFB\u627E\u540C\u4F34\u3001\u63A8\u52A8\u6B63\u4E49\u4EFB\u52A1\u6210\u529F\u3002",
    nightVision: "\u65E0\u591C\u95F4\u89C6\u91CE",
    seenBy: "\u65E0\u73A9\u5BB6\u53EF\u5728\u591C\u95F4\u770B\u5230\u4F60"
  },
  assassin: {
    role: "assassin",
    name: "\u523A\u5BA2",
    alignment: "evil",
    alignmentName: "\u574F\u4EBA\u9635\u8425",
    description: "\u574F\u4EBA\u6838\u5FC3\u89D2\u8272\u3002\u5F53\u597D\u4EBA\u7387\u5148\u5B8C\u6210\u4E09\u6B21\u4EFB\u52A1\u65F6\uFF0C\u4F60\u6709\u4E00\u6B21\u523A\u6740\u6885\u6797\u7FFB\u76D8\u7684\u673A\u4F1A\u3002",
    nightVision: "\u53EF\u89C1\u83AB\u7518\u5A1C\u3001\u83AB\u5FB7\u96F7\u5FB7\u3001\u722A\u7259\u7B49\u574F\u4EBA\u961F\u53CB\uFF08\u770B\u4E0D\u5230\u5965\u4F2F\u4F26\uFF09",
    seenBy: "\u6885\u6797\u53CA\u5176\u4ED6\u9664\u5965\u4F2F\u4F26\u5916\u7684\u574F\u4EBA\u961F\u53CB"
  },
  morgana: {
    role: "morgana",
    name: "\u83AB\u7518\u5A1C",
    alignment: "evil",
    alignmentName: "\u574F\u4EBA\u9635\u8425",
    description: "\u5728\u6D3E\u897F\u7EF4\u5C14\u7684\u89C6\u91CE\u4E2D\u4F60\u4F1A\u4E0E\u6885\u6797\u4E00\u540C\u51FA\u73B0\uFF0C\u501F\u6B64\u4F2A\u88C5\u6885\u6797\u8BEF\u5BFC\u6D3E\u897F\u7EF4\u5C14\u3002",
    nightVision: "\u53EF\u89C1\u523A\u5BA2\u3001\u83AB\u5FB7\u96F7\u5FB7\u3001\u722A\u7259\u7B49\u574F\u4EBA\u961F\u53CB\uFF08\u770B\u4E0D\u5230\u5965\u4F2F\u4F26\uFF09",
    seenBy: "\u6885\u6797\u3001\u6D3E\u897F\u7EF4\u5C14\uFF08\u4F2A\u88C5\u5019\u9009\uFF09\u3001\u9664\u5965\u4F2F\u4F26\u5916\u7684\u574F\u4EBA\u961F\u53CB"
  },
  mordred: {
    role: "mordred",
    name: "\u83AB\u5FB7\u96F7\u5FB7",
    alignment: "evil",
    alignmentName: "\u574F\u4EBA\u9635\u8425",
    description: "\u6885\u6797\u65E0\u6CD5\u5728\u591C\u95F4\u770B\u5230\u4F60\u7684\u8EAB\u4EFD\uFF0C\u4F60\u53EF\u4EE5\u6F5C\u4F0F\u5728\u597D\u4EBA\u9635\u8425\u4E2D\u5236\u9020\u6DF7\u4E71\u3002",
    nightVision: "\u53EF\u89C1\u523A\u5BA2\u3001\u83AB\u7518\u5A1C\u3001\u722A\u7259\u7B49\u574F\u4EBA\u961F\u53CB\uFF08\u770B\u4E0D\u5230\u5965\u4F2F\u4F26\uFF09",
    seenBy: "\u9664\u5965\u4F2F\u4F26\u5916\u7684\u574F\u4EBA\u961F\u53CB\uFF08\u6885\u6797\u770B\u4E0D\u5230\u4F60\uFF09"
  },
  oberon: {
    role: "oberon",
    name: "\u5965\u4F2F\u4F26",
    alignment: "evil",
    alignmentName: "\u574F\u4EBA\u9635\u8425",
    description: "\u4F60\u770B\u4E0D\u5230\u574F\u4EBA\u961F\u53CB\uFF0C\u5176\u4ED6\u574F\u4EBA\u4E5F\u770B\u4E0D\u5230\u4F60\uFF0C\u4F46\u6885\u6797\u4ECD\u80FD\u770B\u5230\u4F60\u3002",
    nightVision: "\u65E0\u591C\u95F4\u89C6\u91CE\uFF08\u4E0D\u77E5\u9053\u574F\u4EBA\u961F\u53CB\u662F\u8C01\uFF09",
    seenBy: "\u4EC5\u6885\u6797\u53EF\u89C1\uFF08\u574F\u4EBA\u961F\u53CB\u4E5F\u770B\u4E0D\u5230\u4F60\uFF09"
  },
  minion: {
    role: "minion",
    name: "\u83AB\u5FB7\u96F7\u5FB7\u7684\u722A\u7259",
    alignment: "evil",
    alignmentName: "\u574F\u4EBA\u9635\u8425",
    description: "\u666E\u901A\u574F\u4EBA\u89D2\u8272\uFF0C\u591C\u95F4\u4E0E\u9664\u5965\u4F2F\u4F26\u5916\u7684\u574F\u4EBA\u961F\u53CB\u4E92\u8BA4\u8EAB\u4EFD\u3002",
    nightVision: "\u53EF\u89C1\u523A\u5BA2\u3001\u83AB\u7518\u5A1C\u3001\u83AB\u5FB7\u96F7\u5FB7\u53CA\u5176\u4ED6\u722A\u7259\uFF08\u770B\u4E0D\u5230\u5965\u4F2F\u4F26\uFF09",
    seenBy: "\u6885\u6797\u53CA\u5176\u4ED6\u9664\u5965\u4F2F\u4F26\u5916\u7684\u574F\u4EBA\u961F\u53CB"
  }
};
var PHASE_LABELS = {
  lobby: "\u7B49\u5F85\u96C6\u7ED3",
  team_select: "\u961F\u957F\u7EC4\u961F",
  team_vote: "\u5168\u5458\u6295\u7968",
  quest_vote: "\u6267\u884C\u4EFB\u52A1",
  lady_inspect: "\u6E56\u4E2D\u5973\u795E\u9A8C\u4EBA",
  assassinate: "\u523A\u5BA2\u523A\u6740",
  finished: "\u6E38\u620F\u7ED3\u675F"
};
var WIN_REASON_LABELS = {
  three_succeeded_quests: "\u597D\u4EBA\u7387\u5148\u5B8C\u6210 3 \u6B21\u4EFB\u52A1\uFF0C\u4E14\u573A\u4E0A\u65E0\u523A\u5BA2\uFF0C\u597D\u4EBA\u76F4\u63A5\u83B7\u80DC",
  assassination_missed: "\u597D\u4EBA\u5B8C\u6210 3 \u6B21\u4EFB\u52A1\uFF0C\u523A\u5BA2\u672A\u80FD\u523A\u4E2D\u6885\u6797\uFF0C\u597D\u4EBA\u9635\u8425\u83B7\u80DC",
  three_failed_quests: "\u574F\u4EBA\u6210\u529F\u7834\u574F 3 \u6B21\u4EFB\u52A1\uFF0C\u574F\u4EBA\u9635\u8425\u83B7\u80DC",
  five_rejections: "\u540C\u4E00\u8F6E\u8FDE\u7EED 5 \u6B21\u7EC4\u961F\u88AB\u5426\u51B3\uFF08\u6D41\u5C40\uFF09\uFF0C\u574F\u4EBA\u9635\u8425\u76F4\u63A5\u83B7\u80DC",
  merlin_assassinated: "\u523A\u5BA2\u7CBE\u51C6\u523A\u6740\u6885\u6797\uFF0C\u574F\u4EBA\u9635\u8425\u9006\u8F6C\u83B7\u80DC"
};
var DEFAULT_CONFIG = {
  mode: "auto",
  percival: true,
  morgana: true,
  mordred: false,
  oberon: false,
  ladyOfLake: false
};
function requiredFails(playerCount, questNumber) {
  return playerCount >= 7 && questNumber === 4 ? 2 : 1;
}
function normalizePlayerName(name) {
  if (typeof name !== "string") {
    throw new AvalonError(400, "INVALID_PLAYER_NAME", "\u73A9\u5BB6\u6635\u79F0\u5FC5\u987B\u662F\u5B57\u7B26\u4E32");
  }
  const trimmed = name.replace(/[\u200B\u200C\uFEFF]/g, "").trim();
  if (!trimmed || !trimmed.replace(/\u200D/g, "").trim()) {
    throw new AvalonError(400, "INVALID_PLAYER_NAME", "\u73A9\u5BB6\u6635\u79F0\u4E0D\u80FD\u4E3A\u7A7A");
  }
  if (trimmed.length > 24) {
    throw new AvalonError(400, "INVALID_PLAYER_NAME", "\u73A9\u5BB6\u6635\u79F0\u4E0D\u80FD\u8D85\u8FC7 24 \u4E2A\u5B57\u7B26");
  }
  return trimmed;
}
function normalizePlayerKey(name) {
  return name.normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/g, "").trim().replace(/\s+/g, " ").toLowerCase();
}
function normalizeRoomPassword(raw) {
  if (raw === void 0 || raw === null) {
    return null;
  }
  if (typeof raw !== "string") {
    throw new AvalonError(400, "INVALID_ROOM_PASSWORD", "\u623F\u95F4\u5BC6\u7801\u5FC5\u987B\u662F\u5B57\u7B26\u4E32");
  }
  const trimmed = raw.replace(/[\u200B\u200C\uFEFF]/g, "").trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > 24) {
    throw new AvalonError(400, "INVALID_ROOM_PASSWORD", "\u623F\u95F4\u5BC6\u7801\u4E0D\u80FD\u8D85\u8FC7 24 \u4E2A\u5B57\u7B26");
  }
  return trimmed;
}
function defaultAutoRoles(playerCount) {
  switch (playerCount) {
    case 5:
      return ["merlin", "percival", "servant", "morgana", "assassin"];
    case 6:
      return ["merlin", "percival", "servant", "servant", "morgana", "assassin"];
    case 7:
      return ["merlin", "percival", "servant", "servant", "morgana", "assassin", "oberon"];
    case 8:
      return ["merlin", "percival", "servant", "servant", "servant", "morgana", "assassin", "minion"];
    case 9:
      return ["merlin", "percival", "servant", "servant", "servant", "servant", "morgana", "assassin", "mordred"];
    case 10:
      return [
        "merlin",
        "percival",
        "servant",
        "servant",
        "servant",
        "servant",
        "morgana",
        "assassin",
        "mordred",
        "oberon"
      ];
    default:
      throw new AvalonError(400, "INVALID_PLAYER_COUNT", "\u963F\u74E6\u9686\u4EC5\u652F\u6301 5 \u81F3 10 \u540D\u73A9\u5BB6");
  }
}
function buildRolePool(playerCount, config) {
  if (playerCount < 5 || playerCount > 10) {
    throw new AvalonError(400, "INVALID_PLAYER_COUNT", "\u963F\u74E6\u9686\u4EC5\u652F\u6301 5 \u81F3 10 \u540D\u73A9\u5BB6");
  }
  if (config.mode === "auto") {
    return defaultAutoRoles(playerCount);
  }
  const evilCount = EVIL_COUNTS[playerCount];
  const goodCount = playerCount - evilCount;
  const goodRoles = ["merlin"];
  if (config.percival) goodRoles.push("percival");
  const evilRoles = ["assassin"];
  if (config.morgana) evilRoles.push("morgana");
  if (config.mordred) evilRoles.push("mordred");
  if (config.oberon) evilRoles.push("oberon");
  if (goodRoles.length > goodCount) {
    throw new AvalonError(
      400,
      "INVALID_ROLE_CONFIG",
      `${playerCount} \u4EBA\u5C40\u6700\u591A\u5305\u542B ${goodCount} \u540D\u597D\u4EBA\uFF0C\u65E0\u6CD5\u5BB9\u7EB3\u5F53\u524D\u597D\u4EBA\u7279\u6B8A\u89D2\u8272`
    );
  }
  if (evilRoles.length > evilCount) {
    throw new AvalonError(
      400,
      "INVALID_ROLE_CONFIG",
      `${playerCount} \u4EBA\u5C40\u4EC5\u5305\u542B ${evilCount} \u540D\u574F\u4EBA\uFF08\u542B\u523A\u5BA2\uFF09\uFF0C\u6700\u591A\u53EF\u989D\u5916\u9009\u62E9 ${evilCount - 1} \u4E2A\u574F\u4EBA\u7279\u6B8A\u89D2\u8272`
    );
  }
  while (goodRoles.length < goodCount) goodRoles.push("servant");
  while (evilRoles.length < evilCount) evilRoles.push("minion");
  return [...goodRoles, ...evilRoles];
}
var CANONICAL_ROLE_ORDER = [
  "merlin",
  "percival",
  "servant",
  "assassin",
  "morgana",
  "mordred",
  "oberon",
  "minion"
];
function summarizeRolePool(roles) {
  const counts = /* @__PURE__ */ new Map();
  for (const role of roles) {
    counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  const summary = [];
  for (const role of CANONICAL_ROLE_ORDER) {
    const count = counts.get(role) ?? 0;
    if (count > 0) {
      const meta = ROLE_INFO[role];
      summary.push({
        role,
        name: meta.name,
        alignment: meta.alignment,
        count
      });
    }
  }
  return summary;
}
function createRng(seed) {
  if (seed !== void 0 && seed !== "") {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    let state = h >>> 0 || 1;
    return () => {
      state = state + 1831565813 >>> 0;
      let t = Math.imul(state ^ state >>> 15, 1 | state);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  return () => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] / 4294967296;
  };
}
function shuffleInPlace(items, rng) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
function addEvent(state, type, message, timestamp) {
  const seq = state.events.length > 0 ? state.events[state.events.length - 1].seq + 1 : 1;
  state.events.push({ seq, type, message, timestamp });
  if (state.events.length > 200) {
    state.events.splice(0, state.events.length - 200);
  }
}
function touch(state, timestamp = Date.now()) {
  state.updatedAt = timestamp;
  state.version += 1;
}
function findPlayer(state, playerName) {
  const clean = normalizePlayerName(playerName);
  const found = state.players.find((p) => p.name === clean);
  if (!found) {
    throw new AvalonError(404, "PLAYER_NOT_FOUND", `\u73A9\u5BB6\u300C${clean}\u300D\u4E0D\u5728\u8BE5\u623F\u95F4\u4E2D`);
  }
  return found;
}
function assertHost(state, actor, actionLabel) {
  if (!state.host) {
    throw new AvalonError(409, "NO_HOST", "\u5F53\u524D\u623F\u95F4\u6682\u65E0\u623F\u4E3B");
  }
  let cleanActor = "";
  if (typeof actor === "string") {
    cleanActor = actor.replace(/[\u200B\u200C\uFEFF]/g, "").trim();
  }
  if (!cleanActor || cleanActor !== state.host) {
    throw new AvalonError(403, "NOT_HOST", `\u4EC5\u623F\u4E3B\u300C${state.host}\u300D\u53EF\u4EE5${actionLabel}`);
  }
  return cleanActor;
}
function assertCanDeleteRoom(state, actor) {
  if (!state.host) {
    return;
  }
  assertHost(state, actor, "\u89E3\u6563\u623F\u95F4");
}
function advanceQuest(state, now) {
  state.questNumber += 1;
  state.leaderIndex = (state.leaderIndex + 1) % state.players.length;
  state.rejectTrack = 0;
  state.proposedTeam = [];
  state.teamVotes = {};
  state.questVotes = {};
  state.phase = "team_select";
  const nextLeader = state.players[state.leaderIndex].name;
  addEvent(
    state,
    "quest_advance",
    `\u8FDB\u5165\u7B2C ${state.questNumber} \u8F6E\u4EFB\u52A1\uFF08\u9700 ${QUEST_TEAM_SIZES[state.players.length][state.questNumber - 1]} \u4EBA\uFF09\uFF0C\u961F\u957F\u4E3A\u300C${nextLeader}\u300D`,
    now
  );
}
function createRoomState(roomId, options) {
  const now = options?.now ?? Date.now();
  const password = normalizeRoomPassword(options?.password);
  const state = {
    roomId,
    createdAt: now,
    updatedAt: now,
    version: 1,
    phase: "lobby",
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
        type: "room_created",
        message: `\u623F\u95F4 ${roomId} \u5DF2\u521B\u5EFA${password ? "\uFF08\u5BC6\u7801\u623F\u95F4\uFF09" : ""}`,
        timestamp: now
      }
    ]
  };
  if (options?.config) {
    updateConfig(state, options.config, now);
  }
  if (options?.host && options.host.trim()) {
    joinPlayer(state, options.host, now);
  }
  return state;
}
function joinPlayer(state, name, now = Date.now()) {
  const cleanName = normalizePlayerName(name);
  if (state.phase !== "lobby") {
    throw new AvalonError(409, "GAME_ALREADY_STARTED", "\u6E38\u620F\u5DF2\u7ECF\u5F00\u59CB\uFF0C\u5F53\u524D\u9636\u6BB5\u65E0\u6CD5\u52A0\u5165\u65B0\u73A9\u5BB6");
  }
  const cleanKey = normalizePlayerKey(cleanName);
  const duplicate = state.players.find((p) => normalizePlayerKey(p.name) === cleanKey);
  if (duplicate) {
    const msg = duplicate.name === cleanName ? `\u6635\u79F0\u300C${cleanName}\u300D\u5DF2\u88AB\u4F7F\u7528\uFF0C\u8BF7\u66F4\u6362\u4E00\u4E2A\u4E0D\u540C\u7684\u6635\u79F0` : `\u6635\u79F0\u300C${cleanName}\u300D\u4E0E\u623F\u95F4\u5185\u73A9\u5BB6\u300C${duplicate.name}\u300D\u91CD\u540D\uFF0C\u8BF7\u66F4\u6362\u4E00\u4E2A\u4E0D\u540C\u7684\u6635\u79F0`;
    throw new AvalonError(409, "DUPLICATE_PLAYER_NAME", msg);
  }
  if (state.players.length >= 10) {
    throw new AvalonError(409, "ROOM_FULL", "\u623F\u95F4\u5DF2\u6EE1\uFF08\u6700\u591A\u652F\u6301 10 \u540D\u73A9\u5BB6\uFF09");
  }
  state.players.push({
    name: cleanName,
    seat: state.players.length,
    role: null,
    alignment: null
  });
  if (!state.host) {
    state.host = cleanName;
  }
  addEvent(state, "player_joined", `\u73A9\u5BB6\u300C${cleanName}\u300D\u52A0\u5165\u4E86\u623F\u95F4\uFF08\u5F53\u524D ${state.players.length} \u4EBA\uFF09`, now);
  touch(state, now);
  return state;
}
function leavePlayer(state, name, now = Date.now()) {
  const cleanName = normalizePlayerName(name);
  if (state.phase !== "lobby" && state.phase !== "finished") {
    throw new AvalonError(409, "GAME_ALREADY_STARTED", "\u5BF9\u5C40\u8FDB\u884C\u4E2D\u65E0\u6CD5\u9000\u51FA\u623F\u95F4\uFF08\u53EF\u5728\u7B49\u5F85\u9636\u6BB5\u6216\u672C\u5C40\u7ED3\u675F\u540E\u9000\u51FA\uFF09");
  }
  const index = state.players.findIndex((p) => p.name === cleanName);
  if (index === -1) {
    throw new AvalonError(404, "PLAYER_NOT_FOUND", `\u73A9\u5BB6\u300C${cleanName}\u300D\u4E0D\u5728\u623F\u95F4\u4E2D`);
  }
  const wasHost = state.host === cleanName;
  state.players.splice(index, 1);
  state.players.forEach((p, idx) => {
    p.seat = idx;
  });
  if (wasHost) {
    state.host = state.players[0]?.name ?? null;
  }
  const hostSuffix = wasHost && state.host ? `\uFF0C\u623F\u4E3B\u5DF2\u79FB\u4EA4\u81F3\u300C${state.host}\u300D` : "";
  addEvent(state, "player_left", `\u73A9\u5BB6\u300C${cleanName}\u300D\u79BB\u5F00\u4E86\u623F\u95F4${hostSuffix}\uFF08\u5F53\u524D ${state.players.length} \u4EBA\uFF09`, now);
  touch(state, now);
  return state;
}
function kickPlayer(state, actor, target, now = Date.now()) {
  if (state.phase !== "lobby") {
    throw new AvalonError(409, "GAME_ALREADY_STARTED", "\u6E38\u620F\u5DF2\u7ECF\u5F00\u59CB\uFF0C\u4EC5\u53EF\u5728\u7B49\u5F85\u9636\u6BB5\u8E22\u51FA\u73A9\u5BB6");
  }
  const hostName = assertHost(state, actor, "\u8E22\u51FA\u73A9\u5BB6");
  const cleanTarget = normalizePlayerName(target);
  if (cleanTarget === hostName) {
    throw new AvalonError(400, "CANNOT_KICK_SELF", "\u623F\u4E3B\u4E0D\u80FD\u8E22\u51FA\u81EA\u5DF1\uFF0C\u5982\u9700\u79BB\u5F00\u8BF7\u70B9\u51FB\u9000\u51FA\u6216\u89E3\u6563\u623F\u95F4");
  }
  const index = state.players.findIndex((p) => p.name === cleanTarget);
  if (index === -1) {
    throw new AvalonError(404, "PLAYER_NOT_FOUND", `\u73A9\u5BB6\u300C${cleanTarget}\u300D\u4E0D\u5728\u623F\u95F4\u4E2D`);
  }
  state.players.splice(index, 1);
  state.players.forEach((p, idx) => {
    p.seat = idx;
  });
  addEvent(
    state,
    "player_kicked",
    `\u623F\u4E3B\u300C${hostName}\u300D\u5C06\u73A9\u5BB6\u300C${cleanTarget}\u300D\u79FB\u51FA\u4E86\u623F\u95F4\uFF08\u5F53\u524D ${state.players.length} \u4EBA\uFF09`,
    now
  );
  touch(state, now);
  return state;
}
function updateConfig(state, patch, now = Date.now()) {
  if (state.phase !== "lobby") {
    throw new AvalonError(409, "GAME_ALREADY_STARTED", "\u4EC5\u53EF\u5728\u7B49\u5F85\u9636\u6BB5\u4FEE\u6539\u5BF9\u5C40\u914D\u7F6E");
  }
  const next = { ...state.config };
  let roleFieldTouched = false;
  if (typeof patch.percival === "boolean") {
    next.percival = patch.percival;
    roleFieldTouched = true;
  }
  if (typeof patch.morgana === "boolean") {
    next.morgana = patch.morgana;
    roleFieldTouched = true;
  }
  if (typeof patch.mordred === "boolean") {
    next.mordred = patch.mordred;
    roleFieldTouched = true;
  }
  if (typeof patch.oberon === "boolean") {
    next.oberon = patch.oberon;
    roleFieldTouched = true;
  }
  if (typeof patch.ladyOfLake === "boolean") {
    next.ladyOfLake = patch.ladyOfLake;
  }
  if (patch.mode === "auto" || patch.mode === "custom") {
    next.mode = patch.mode;
  } else if (roleFieldTouched) {
    next.mode = "custom";
  }
  const changed = next.mode !== state.config.mode || next.percival !== state.config.percival || next.morgana !== state.config.morgana || next.mordred !== state.config.mordred || next.oberon !== state.config.oberon || next.ladyOfLake !== state.config.ladyOfLake;
  if (!changed) {
    return state;
  }
  state.config = next;
  addEvent(
    state,
    "config_updated",
    `\u914D\u7F6E\u5DF2\u66F4\u65B0\uFF08${next.mode === "auto" ? "\u7ECF\u5178\u81EA\u52A8\u914D\u7F6E" : "\u81EA\u5B9A\u4E49\u89D2\u8272"}${next.ladyOfLake ? " \xB7 \u542B\u6E56\u4E2D\u5973\u795E" : ""}\uFF09`,
    now
  );
  touch(state, now);
  return state;
}
function startGame(state, options) {
  const now = options?.now ?? Date.now();
  if (state.phase !== "lobby") {
    throw new AvalonError(409, "GAME_ALREADY_STARTED", "\u6E38\u620F\u5DF2\u7ECF\u5F00\u59CB");
  }
  if (state.host || state.players.length > 0) {
    assertHost(state, options?.actor, "\u5F00\u59CB\u6E38\u620F");
  }
  const n = state.players.length;
  if (n < 5 || n > 10) {
    throw new AvalonError(400, "INVALID_PLAYER_COUNT", `\u963F\u74E6\u9686\u9700\u8981 5 \u81F3 10 \u540D\u73A9\u5BB6\u624D\u80FD\u5F00\u5C40\uFF08\u5F53\u524D ${n} \u4EBA\uFF09`);
  }
  if (new Set(state.players.map((p) => normalizePlayerKey(p.name))).size !== n) {
    throw new AvalonError(409, "DUPLICATE_PLAYER_NAME", "\u623F\u95F4\u5185\u5B58\u5728\u91CD\u590D\u6635\u79F0\uFF0C\u65E0\u6CD5\u5F00\u59CB\u6E38\u620F");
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
  state.phase = "team_select";
  const leaderName = state.players[state.leaderIndex].name;
  const teamSize = QUEST_TEAM_SIZES[n][0];
  addEvent(
    state,
    "game_started",
    `\u6E38\u620F\u5F00\u59CB\uFF08${n}\u4EBA\u5C40\uFF09\uFF01\u7B2C 1 \u8F6E\u9700\u8981 ${teamSize} \u4EBA\u51FA\u961F\uFF0C\u9996\u4EFB\u961F\u957F\u4E3A\u300C${leaderName}\u300D${state.ladyHolder ? `\uFF0C\u6E56\u4E2D\u5973\u795E\u521D\u59CB\u6301\u6709\u8005\u4E3A\u300C${state.ladyHolder}\u300D` : ""}`,
    now
  );
  touch(state, now);
  return state;
}
function computePrivateView(state, playerName) {
  if (state.phase === "lobby") {
    return null;
  }
  const player = findPlayer(state, playerName);
  if (!player.role || !player.alignment) {
    return null;
  }
  const sortedPlayers = [...state.players].sort((a, b) => a.seat - b.seat);
  const hasMorgana = sortedPlayers.some((p) => p.role === "morgana");
  const vision = [];
  switch (player.role) {
    case "merlin":
      for (const p of sortedPlayers) {
        if (p.alignment === "evil" && p.role !== "mordred") {
          vision.push({ name: p.name, seat: p.seat, label: "\u574F\u4EBA\u9635\u8425" });
        }
      }
      break;
    case "percival":
      for (const p of sortedPlayers) {
        if (p.role === "merlin" || p.role === "morgana") {
          vision.push({
            name: p.name,
            seat: p.seat,
            label: hasMorgana ? "\u6885\u6797/\u83AB\u7518\u5A1C\u5019\u9009" : "\u6885\u6797"
          });
        }
      }
      break;
    case "assassin":
    case "morgana":
    case "mordred":
    case "minion":
      for (const p of sortedPlayers) {
        if (p.name !== player.name && p.alignment === "evil" && p.role !== "oberon") {
          vision.push({ name: p.name, seat: p.seat, label: "\u574F\u4EBA\u961F\u53CB" });
        }
      }
      break;
    case "oberon":
    case "servant":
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
    myTeamVote: state.phase === "team_vote" && Object.prototype.hasOwnProperty.call(state.teamVotes, player.name) ? state.teamVotes[player.name] : null,
    myQuestVote: state.phase === "quest_vote" && Object.prototype.hasOwnProperty.call(state.questVotes, player.name) ? state.questVotes[player.name] : null
  };
}
function proposeTeam(state, playerName, teamInput, now = Date.now()) {
  if (state.phase !== "team_select") {
    throw new AvalonError(409, "INVALID_PHASE", `\u5F53\u524D\u9636\u6BB5\u4E3A\u300C${PHASE_LABELS[state.phase]}\u300D\uFF0C\u4E0D\u80FD\u63D0\u540D\u51FA\u961F`);
  }
  const actor = findPlayer(state, normalizePlayerName(playerName));
  const currentLeader = state.players[state.leaderIndex];
  if (actor.name !== currentLeader.name) {
    throw new AvalonError(403, "NOT_LEADER", `\u5F53\u524D\u961F\u957F\u662F\u300C${currentLeader.name}\u300D\uFF0C\u4EC5\u961F\u957F\u53EF\u4EE5\u9009\u4EBA\u51FA\u961F`);
  }
  if (!Array.isArray(teamInput)) {
    throw new AvalonError(400, "INVALID_TEAM", "\u51FA\u961F\u540D\u5355\u5FC5\u987B\u662F\u73A9\u5BB6\u6635\u79F0\u6570\u7EC4");
  }
  const cleanTeam = teamInput.map((member) => normalizePlayerName(member));
  const expectedSize = QUEST_TEAM_SIZES[state.players.length][state.questNumber - 1];
  if (cleanTeam.length !== expectedSize) {
    throw new AvalonError(
      400,
      "INVALID_TEAM_SIZE",
      `\u7B2C ${state.questNumber} \u8F6E\u4EFB\u52A1\u5FC5\u987B\u9009\u62E9 ${expectedSize} \u540D\u73A9\u5BB6\uFF08\u5F53\u524D\u9009\u62E9\u4E86 ${cleanTeam.length} \u540D\uFF09`
    );
  }
  if (new Set(cleanTeam).size !== cleanTeam.length) {
    throw new AvalonError(400, "DUPLICATE_TEAM_MEMBER", "\u51FA\u961F\u540D\u5355\u4E2D\u4E0D\u80FD\u5305\u542B\u91CD\u590D\u73A9\u5BB6");
  }
  for (const member of cleanTeam) {
    findPlayer(state, member);
  }
  state.proposedTeam = cleanTeam;
  state.teamVotes = {};
  state.phase = "team_vote";
  addEvent(
    state,
    "team_proposed",
    `\u961F\u957F\u300C${actor.name}\u300D\u63D0\u540D\u7B2C ${state.questNumber} \u8F6E\u51FA\u961F\u540D\u5355\uFF1A[${cleanTeam.join("\u3001")}]\uFF0C\u8FDB\u5165\u5168\u5458\u6295\u7968`,
    now
  );
  touch(state, now);
  return state;
}
function submitTeamVote(state, playerName, approve, now = Date.now()) {
  if (state.phase !== "team_vote") {
    throw new AvalonError(409, "INVALID_PHASE", `\u5F53\u524D\u9636\u6BB5\u4E3A\u300C${PHASE_LABELS[state.phase]}\u300D\uFF0C\u4E0D\u80FD\u8FDB\u884C\u7EC4\u961F\u6295\u7968`);
  }
  if (typeof approve !== "boolean") {
    throw new AvalonError(400, "INVALID_VOTE", "\u6295\u7968\u53C2\u6570 approve \u5FC5\u987B\u662F\u5E03\u5C14\u503C");
  }
  const actor = findPlayer(state, normalizePlayerName(playerName));
  if (Object.prototype.hasOwnProperty.call(state.teamVotes, actor.name)) {
    throw new AvalonError(409, "ALREADY_VOTED", `\u73A9\u5BB6\u300C${actor.name}\u300D\u672C\u8F6E\u7EC4\u961F\u5DF2\u7ECF\u6295\u8FC7\u7968`);
  }
  state.teamVotes[actor.name] = approve;
  if (Object.keys(state.teamVotes).length === state.players.length) {
    let approveCount = 0;
    let rejectCount = 0;
    const approveNames = [];
    const rejectNames = [];
    const orderedVotes = {};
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
    const voteDetail = `\u8D5E\u6210\uFF1A${approveNames.length ? approveNames.join("\u3001") : "\u65E0"}\uFF5C\u53CD\u5BF9\uFF1A${rejectNames.length ? rejectNames.join("\u3001") : "\u65E0"}`;
    const approved = approveCount > state.players.length / 2;
    const proposalNumber = state.proposalHistory.filter((item) => item.questNumber === state.questNumber).length + 1;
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
      timestamp: now
    });
    if (approved) {
      state.rejectTrack = 0;
      state.questVotes = {};
      state.phase = "quest_vote";
      addEvent(
        state,
        "team_vote_passed",
        `\u7EC4\u961F\u6295\u7968\u901A\u8FC7\uFF08${approveCount} \u8D5E\u6210 / ${rejectCount} \u53CD\u5BF9\uFF1B${voteDetail}\uFF09\uFF01\u4EFB\u52A1\u5C0F\u961F [${state.proposedTeam.join("\u3001")}] \u5F00\u59CB\u6267\u884C\u7B2C ${state.questNumber} \u8F6E\u4EFB\u52A1`,
        now
      );
    } else {
      state.rejectTrack += 1;
      if (state.rejectTrack >= 5) {
        state.proposedTeam = [];
        state.teamVotes = {};
        state.winner = "evil";
        state.winReason = "five_rejections";
        state.phase = "finished";
        addEvent(
          state,
          "five_rejections",
          `\u7EC4\u961F\u6295\u7968\u672A\u901A\u8FC7\uFF08${approveCount} \u8D5E\u6210 / ${rejectCount} \u53CD\u5BF9\uFF1B${voteDetail}\uFF09\uFF0C\u8FDE\u7EED\u6D41\u5C40\u8FBE\u5230 5 \u6B21\uFF0C\u574F\u4EBA\u9635\u8425\u76F4\u63A5\u83B7\u80DC\uFF01`,
          now
        );
      } else {
        state.leaderIndex = (state.leaderIndex + 1) % state.players.length;
        state.proposedTeam = [];
        state.teamVotes = {};
        state.phase = "team_select";
        const nextLeader = state.players[state.leaderIndex].name;
        addEvent(
          state,
          "team_vote_rejected",
          `\u7EC4\u961F\u6295\u7968\u672A\u901A\u8FC7\uFF08${approveCount} \u8D5E\u6210 / ${rejectCount} \u53CD\u5BF9\uFF1B${voteDetail}\uFF0C\u8FDE\u7EED\u6D41\u5C40 ${state.rejectTrack}/5\uFF09\uFF0C\u961F\u957F\u987A\u5EF6\u81F3\u300C${nextLeader}\u300D`,
          now
        );
      }
    }
  }
  touch(state, now);
  return state;
}
function submitQuestVote(state, playerName, success, now = Date.now()) {
  if (state.phase !== "quest_vote") {
    throw new AvalonError(409, "INVALID_PHASE", `\u5F53\u524D\u9636\u6BB5\u4E3A\u300C${PHASE_LABELS[state.phase]}\u300D\uFF0C\u4E0D\u80FD\u6267\u884C\u4EFB\u52A1\u6295\u7968`);
  }
  if (typeof success !== "boolean") {
    throw new AvalonError(400, "INVALID_QUEST_VOTE", "\u4EFB\u52A1\u53C2\u6570 success \u5FC5\u987B\u662F\u5E03\u5C14\u503C");
  }
  const actor = findPlayer(state, normalizePlayerName(playerName));
  if (!state.proposedTeam.includes(actor.name)) {
    throw new AvalonError(403, "NOT_ON_TEAM", `\u73A9\u5BB6\u300C${actor.name}\u300D\u4E0D\u5728\u672C\u8F6E\u4EFB\u52A1\u5C0F\u961F\u4E2D`);
  }
  if (Object.prototype.hasOwnProperty.call(state.questVotes, actor.name)) {
    throw new AvalonError(409, "ALREADY_VOTED", `\u73A9\u5BB6\u300C${actor.name}\u300D\u672C\u8F6E\u4EFB\u52A1\u5DF2\u7ECF\u63D0\u4EA4\u8FC7\u6295\u7968`);
  }
  if (actor.alignment === "good" && !success) {
    throw new AvalonError(400, "GOOD_MUST_SUCCEED", "\u597D\u4EBA\u9635\u8425\u53EA\u80FD\u6295\u4EFB\u52A1\u6210\u529F");
  }
  state.questVotes[actor.name] = success;
  if (Object.keys(state.questVotes).length === state.proposedTeam.length) {
    let successCount = 0;
    let failCount = 0;
    const votesByPlayer = {};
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
      timestamp: now
    });
    addEvent(
      state,
      "quest_resolved",
      `\u7B2C ${state.questNumber} \u8F6E\u4EFB\u52A1\u7ED3\u7B97\uFF1A${successCount} \u6210\u529F / ${failCount} \u5931\u8D25\uFF08\u9700 ${reqFails} \u8D25\u5224\u5B9A\u5931\u8D25\uFF09\u2192 \u4EFB\u52A1${passed ? "\u6210\u529F" : "\u5931\u8D25"}`,
      now
    );
    const goodWins = state.questHistory.filter((q) => q.passed).length;
    const evilWins = state.questHistory.filter((q) => !q.passed).length;
    if (evilWins >= 3) {
      state.winner = "evil";
      state.winReason = "three_failed_quests";
      state.phase = "finished";
      addEvent(state, "game_finished", "\u574F\u4EBA\u5DF2\u7834\u574F 3 \u6B21\u4EFB\u52A1\uFF0C\u574F\u4EBA\u9635\u8425\u83B7\u80DC\uFF01", now);
    } else if (goodWins >= 3) {
      const assassin = state.players.find((p) => p.role === "assassin");
      if (assassin) {
        state.phase = "assassinate";
        addEvent(
          state,
          "assassinate_started",
          `\u597D\u4EBA\u5DF2\u5B8C\u6210 3 \u6B21\u4EFB\u52A1\uFF01\u8FDB\u5165\u523A\u5BA2\u523A\u6740\u9636\u6BB5\uFF0C\u523A\u5BA2\u300C${assassin.name}\u300D\u8BF7\u9009\u62E9\u523A\u6740\u76EE\u6807`,
          now
        );
      } else {
        state.winner = "good";
        state.winReason = "three_succeeded_quests";
        state.phase = "finished";
        addEvent(state, "game_finished", "\u597D\u4EBA\u5B8C\u6210 3 \u6B21\u4EFB\u52A1\uFF0C\u597D\u4EBA\u9635\u8425\u83B7\u80DC\uFF01", now);
      }
    } else if (state.config.ladyOfLake && [2, 3, 4].includes(state.questNumber) && state.ladyHolder) {
      const eligible = state.players.filter(
        (p) => p.name !== state.ladyHolder && !state.ladyHistoryHolders.includes(p.name)
      );
      if (eligible.length > 0) {
        state.phase = "lady_inspect";
        addEvent(
          state,
          "lady_started",
          `\u7B2C ${state.questNumber} \u8F6E\u4EFB\u52A1\u7ED3\u675F\uFF0C\u8FDB\u5165\u6E56\u4E2D\u5973\u795E\u9636\u6BB5\uFF0C\u6301\u6709\u8005\u300C${state.ladyHolder}\u300D\u8BF7\u9009\u62E9\u4E00\u540D\u73A9\u5BB6\u67E5\u9A8C\u9635\u8425`,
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
function submitLadyInspect(state, playerName, targetName, now = Date.now()) {
  if (state.phase !== "lady_inspect") {
    throw new AvalonError(409, "INVALID_PHASE", `\u5F53\u524D\u9636\u6BB5\u4E3A\u300C${PHASE_LABELS[state.phase]}\u300D\uFF0C\u4E0D\u80FD\u4F7F\u7528\u6E56\u4E2D\u5973\u795E`);
  }
  const actor = findPlayer(state, normalizePlayerName(playerName));
  if (actor.name !== state.ladyHolder) {
    throw new AvalonError(
      403,
      "NOT_LADY_HOLDER",
      `\u5F53\u524D\u6E56\u4E2D\u5973\u795E\u6301\u6709\u8005\u662F\u300C${state.ladyHolder}\u300D\uFF0C\u4F60\u65E0\u6CD5\u67E5\u9A8C`
    );
  }
  const target = findPlayer(state, normalizePlayerName(targetName));
  if (target.name === actor.name) {
    throw new AvalonError(400, "INVALID_LADY_TARGET", "\u4E0D\u80FD\u67E5\u9A8C\u81EA\u5DF1");
  }
  if (state.ladyHistoryHolders.includes(target.name)) {
    throw new AvalonError(400, "LADY_ALREADY_HELD", `\u73A9\u5BB6\u300C${target.name}\u300D\u66FE\u6301\u6709\u8FC7\u6E56\u4E2D\u5973\u795E\uFF0C\u4E0D\u80FD\u518D\u6B21\u88AB\u67E5\u9A8C`);
  }
  if (!target.alignment) {
    throw new AvalonError(409, "INVALID_STATE", "\u76EE\u6807\u73A9\u5BB6\u5C1A\u672A\u5206\u914D\u9635\u8425");
  }
  state.ladyInspections.push({
    afterQuest: state.questNumber,
    inspector: actor.name,
    target: target.name,
    alignment: target.alignment,
    timestamp: now
  });
  state.ladyHolder = target.name;
  state.ladyHistoryHolders.push(target.name);
  addEvent(
    state,
    "lady_inspected",
    `\u300C${actor.name}\u300D\u4F7F\u7528\u6E56\u4E2D\u5973\u795E\u67E5\u9A8C\u4E86\u300C${target.name}\u300D\u7684\u9635\u8425\uFF0C\u5E76\u5C06\u6E56\u4E2D\u5973\u795E\u79FB\u4EA4\u7ED9\u300C${target.name}\u300D`,
    now
  );
  advanceQuest(state, now);
  touch(state, now);
  return state;
}
function submitAssassinate(state, playerName, targetName, now = Date.now()) {
  if (state.phase !== "assassinate") {
    throw new AvalonError(409, "INVALID_PHASE", `\u5F53\u524D\u9636\u6BB5\u4E3A\u300C${PHASE_LABELS[state.phase]}\u300D\uFF0C\u4E0D\u80FD\u8FDB\u884C\u523A\u6740`);
  }
  const actor = findPlayer(state, normalizePlayerName(playerName));
  if (actor.role !== "assassin") {
    throw new AvalonError(403, "NOT_ASSASSIN", "\u53EA\u6709\u523A\u5BA2\u624D\u80FD\u6267\u884C\u523A\u6740");
  }
  const target = findPlayer(state, normalizePlayerName(targetName));
  if (target.name === actor.name) {
    throw new AvalonError(400, "CANNOT_ASSASSINATE_SELF", "\u523A\u5BA2\u4E0D\u80FD\u523A\u6740\u81EA\u5DF1");
  }
  if (target.alignment === "evil" && target.role !== "oberon") {
    throw new AvalonError(400, "CANNOT_ASSASSINATE_KNOWN_EVIL", "\u523A\u5BA2\u4E0D\u80FD\u523A\u6740\u5DF2\u77E5\u7684\u574F\u4EBA\u961F\u53CB");
  }
  const hitMerlin = target.role === "merlin";
  state.assassination = {
    assassin: actor.name,
    target: target.name,
    hitMerlin,
    timestamp: now
  };
  if (hitMerlin) {
    state.winner = "evil";
    state.winReason = "merlin_assassinated";
    addEvent(
      state,
      "assassinated",
      `\u523A\u5BA2\u300C${actor.name}\u300D\u523A\u6740\u4E86\u300C${target.name}\u300D\u2014\u2014\u547D\u4E2D\u6885\u6797\uFF01\u574F\u4EBA\u9635\u8425\u9006\u8F6C\u83B7\u80DC\uFF01`,
      now
    );
  } else {
    state.winner = "good";
    state.winReason = "assassination_missed";
    addEvent(
      state,
      "assassinated",
      `\u523A\u5BA2\u300C${actor.name}\u300D\u523A\u6740\u4E86\u300C${target.name}\u300D\uFF08\u771F\u5B9E\u8EAB\u4EFD\uFF1A${target.role ? ROLE_INFO[target.role].name : "\u672A\u77E5"}\uFF09\uFF0C\u672A\u80FD\u547D\u4E2D\u6885\u6797\uFF0C\u597D\u4EBA\u9635\u8425\u83B7\u80DC\uFF01`,
      now
    );
  }
  state.phase = "finished";
  touch(state, now);
  return state;
}
function resetRoom(state, options) {
  const now = options?.now ?? Date.now();
  const autoStart = Boolean(options?.autoStart);
  if (state.host || autoStart || state.players.length > 0) {
    assertHost(state, options?.actor, autoStart ? "\u5F00\u542F\u65B0\u4E00\u5C40" : "\u91CD\u7F6E\u623F\u95F4");
  }
  if (autoStart) {
    const n = state.players.length;
    if (n < 5 || n > 10) {
      throw new AvalonError(
        400,
        "INVALID_PLAYER_COUNT",
        `\u5F53\u524D\u623F\u95F4\u4EC5\u5269 ${n} \u540D\u73A9\u5BB6\uFF0C\u9700\u8981 5 \u81F3 10 \u540D\u73A9\u5BB6\u624D\u80FD\u76F4\u63A5\u5F00\u5C40\uFF08\u8BF7\u5148\u56DE\u5230\u7B49\u5F85\u623F\u8865\u5145\u73A9\u5BB6\uFF09`
      );
    }
    buildRolePool(n, state.config);
  }
  state.phase = "lobby";
  state.players = state.players.map((p, idx) => ({
    name: p.name,
    seat: idx,
    role: null,
    alignment: null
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
    addEvent(state, "room_reset", "\u623F\u4E3B\u5F00\u542F\u65B0\u4E00\u5C40\uFF08\u4FDD\u7559\u5F53\u524D\u73A9\u5BB6\u4E0E\u914D\u7F6E\uFF09", now);
    return startGame(state, {
      actor: options?.actor,
      seed: options?.seed,
      shuffleSeats: options?.shuffleSeats,
      now
    });
  }
  addEvent(state, "room_reset", "\u623F\u95F4\u5DF2\u91CD\u7F6E\u4E3A\u7B49\u5F85\u9636\u6BB5\uFF0C\u4FDD\u7559\u5F53\u524D\u73A9\u5BB6\u4E0E\u914D\u7F6E", now);
  touch(state, now);
  return state;
}
function buildPublicView(state, viewerName) {
  const n = state.players.length;
  const isFinished = state.phase === "finished";
  const currentLeader = state.phase !== "lobby" && n > 0 && state.players[state.leaderIndex] ? state.players[state.leaderIndex].name : null;
  let configValid = true;
  let configError = null;
  let plannedRoles = [];
  if (n >= 5 && n <= 10) {
    try {
      const pool = buildRolePool(n, state.config);
      plannedRoles = summarizeRolePool(pool);
    } catch (err) {
      configValid = false;
      configError = err instanceof Error ? err.message : "\u914D\u7F6E\u65E0\u6548";
    }
  } else {
    configValid = false;
    configError = `\u5F53\u524D ${n} \u4EBA\uFF0C\u9700\u8981 5 \u81F3 10 \u4EBA\u624D\u80FD\u5F00\u5C40`;
  }
  const questSizes = QUEST_TEAM_SIZES[n];
  const questPlan = questSizes ? questSizes.map((teamSize, idx) => {
    const qNum = idx + 1;
    const record = state.questHistory.find((q) => q.questNumber === qNum);
    let status = "upcoming";
    if (record) {
      status = "completed";
    } else if (state.phase !== "lobby" && !isFinished && state.questNumber === qNum) {
      status = "current";
    }
    return {
      questNumber: qNum,
      teamSize,
      requiredFails: requiredFails(n, qNum),
      status,
      result: record ? {
        questNumber: record.questNumber,
        leader: record.leader,
        team: [...record.team],
        successCount: record.successCount,
        failCount: record.failCount,
        requiredFails: record.requiredFails,
        passed: record.passed,
        timestamp: record.timestamp
      } : null
    };
  }) : [];
  const requiredTeamSize = state.phase !== "lobby" && !isFinished && questSizes && state.questNumber >= 1 && state.questNumber <= 5 ? questSizes[state.questNumber - 1] : null;
  const votedPlayers = state.players.filter((p) => Object.prototype.hasOwnProperty.call(state.teamVotes, p.name)).map((p) => p.name);
  const submittedPlayers = state.proposedTeam.filter(
    (member) => Object.prototype.hasOwnProperty.call(state.questVotes, member)
  );
  const publicPlayers = state.players.map((p) => ({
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
    alignmentName: isFinished && p.role ? ROLE_INFO[p.role].alignmentName : null
  }));
  const ladyEligibleTargets = state.phase === "lady_inspect" && state.ladyHolder ? state.players.filter((p) => p.name !== state.ladyHolder && !state.ladyHistoryHolders.includes(p.name)).map((p) => p.name) : [];
  const assassinPlayer = state.phase === "assassinate" || isFinished ? state.players.find((p) => p.role === "assassin")?.name ?? null : null;
  let privateView = null;
  if (viewerName) {
    const cleanViewer = viewerName.replace(/[\u200B\u200C\uFEFF]/g, "").trim();
    if (cleanViewer && state.players.some((p) => p.name === cleanViewer) && state.phase !== "lobby") {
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
      error: configError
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
      totalPlayers: n
    },
    questVoteProgress: {
      submittedPlayers,
      submittedCount: submittedPlayers.length,
      totalTeamSize: state.proposedTeam.length
    },
    goodWins: state.questHistory.filter((q) => q.passed).length,
    evilWins: state.questHistory.filter((q) => !q.passed).length,
    questPlan,
    proposalHistory: state.proposalHistory.map((item) => ({
      ...item,
      team: [...item.team],
      votes: { ...item.votes }
    })),
    questHistory: state.questHistory.map((q) => ({
      questNumber: q.questNumber,
      leader: q.leader,
      team: [...q.team],
      successCount: q.successCount,
      failCount: q.failCount,
      requiredFails: q.requiredFails,
      passed: q.passed,
      timestamp: q.timestamp
    })),
    ladyHolder: state.ladyHolder,
    ladyHistoryHolders: [...state.ladyHistoryHolders],
    ladyEligibleTargets,
    ladyInspections: state.ladyInspections.map(
      (item) => isFinished ? { ...item } : {
        afterQuest: item.afterQuest,
        inspector: item.inspector,
        target: item.target,
        timestamp: item.timestamp
      }
    ),
    assassinPlayer,
    assassination: state.assassination ? { ...state.assassination } : null,
    winner: state.winner,
    winnerName: state.winner ? state.winner === "good" ? "\u597D\u4EBA\u9635\u8425" : "\u574F\u4EBA\u9635\u8425" : null,
    winReason: state.winReason,
    winReasonText: state.winReason ? WIN_REASON_LABELS[state.winReason] : null,
    events: [...state.events],
    privateView
  };
}
function buildJudgeView(state) {
  const base = buildPublicView(state);
  const questVotesByPlayer = {};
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
      alignmentName: p.role ? ROLE_INFO[p.role].alignmentName : null
    })),
    rawTeamVotes: { ...state.teamVotes },
    rawQuestVotes: { ...state.questVotes },
    questVotesByPlayer,
    ladyInspectionsFull: state.ladyInspections.map((item) => ({ ...item }))
  };
}

// src/http-shared.ts
var ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
var ROOM_ID_PATTERN = /^[A-Z0-9_-]{2,24}$/;
var ROOM_TTL_MS = 24 * 60 * 60 * 1e3;
var MAX_REGISTRY_ROOMS = 200;
var CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Room-Password, X-Room-Password-Encoded",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "no-store"
};
function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS
    }
  });
}
function errorResponse(err) {
  if (err instanceof AvalonError) {
    return jsonResponse(
      {
        ok: false,
        code: err.code,
        error: err.message
      },
      err.status
    );
  }
  console.error("Unhandled API error:", err);
  return jsonResponse(
    {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "\u670D\u52A1\u5668\u5185\u90E8\u9519\u8BEF"
    },
    500
  );
}
function normalizeRoomId(raw) {
  if (typeof raw !== "string") {
    throw new AvalonError(400, "INVALID_ROOM_ID", "\u623F\u95F4\u53F7\u5FC5\u987B\u662F\u5B57\u7B26\u4E32");
  }
  const normalized = raw.trim().toUpperCase();
  if (!ROOM_ID_PATTERN.test(normalized)) {
    throw new AvalonError(
      400,
      "INVALID_ROOM_ID",
      "\u623F\u95F4\u53F7\u9700\u4E3A 2-24 \u4F4D\u5B57\u6BCD\u3001\u6570\u5B57\u3001\u4E0B\u5212\u7EBF\u6216\u77ED\u6A2A\u7EBF"
    );
  }
  return normalized;
}
function decodeRoomParam(raw) {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new AvalonError(400, "INVALID_ROOM_ID", "\u623F\u95F4\u53F7 URL \u7F16\u7801\u65E0\u6548");
  }
}
function generateRoomId(length = 5) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return out;
}
async function readJsonBody(request) {
  const text = await request.text();
  if (!text.trim()) {
    return {};
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AvalonError(400, "INVALID_JSON", "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F\u5408\u6CD5 JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AvalonError(400, "INVALID_JSON", "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61");
  }
  return parsed;
}
function parseTeamVote(body) {
  if (typeof body.approve === "boolean") {
    return body.approve;
  }
  if (body.vote === "approve") return true;
  if (body.vote === "reject") return false;
  throw new AvalonError(
    400,
    "INVALID_VOTE",
    '\u8BF7\u63D0\u4F9B approve (boolean) \u6216 vote ("approve" | "reject")'
  );
}
function parseQuestVote(body) {
  if (typeof body.success === "boolean") {
    return body.success;
  }
  if (body.action === "success") return true;
  if (body.action === "fail") return false;
  throw new AvalonError(
    400,
    "INVALID_QUEST_VOTE",
    '\u8BF7\u63D0\u4F9B success (boolean) \u6216 action ("success" | "fail")'
  );
}
function extractConfigPatch(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return void 0;
  }
  const obj = raw;
  const patch = {};
  if (obj.mode === "auto" || obj.mode === "custom") patch.mode = obj.mode;
  if (typeof obj.percival === "boolean") patch.percival = obj.percival;
  if (typeof obj.morgana === "boolean") patch.morgana = obj.morgana;
  if (typeof obj.mordred === "boolean") patch.mordred = obj.mordred;
  if (typeof obj.oberon === "boolean") patch.oberon = obj.oberon;
  if (typeof obj.ladyOfLake === "boolean") patch.ladyOfLake = obj.ladyOfLake;
  return patch;
}
function extractRoomPassword(request, url, body) {
  if (body && typeof body.password === "string") {
    const trimmed = body.password.replace(/[\u200B\u200C\uFEFF]/g, "").trim();
    if (trimmed) return trimmed;
  }
  const headerVal = request.headers.get("X-Room-Password");
  if (headerVal !== null) {
    let decoded = headerVal;
    if (request.headers.get("X-Room-Password-Encoded") === "1") {
      try {
        decoded = decodeURIComponent(headerVal);
      } catch {
        throw new AvalonError(400, "INVALID_ROOM_PASSWORD", "\u623F\u95F4\u5BC6\u7801\u8BF7\u6C42\u5934\u7F16\u7801\u65E0\u6548");
      }
    }
    const trimmed = decoded.replace(/[\u200B\u200C\uFEFF]/g, "").trim();
    if (trimmed) return trimmed;
  }
  const targetUrl = url ?? new URL(request.url);
  const queryVal = targetUrl.searchParams.get("password");
  if (queryVal !== null) {
    const trimmed = queryVal.replace(/[\u200B\u200C\uFEFF]/g, "").trim();
    if (trimmed) return trimmed;
  }
  return null;
}
function assertRoomPassword(state, request, url, body) {
  if (!state.password) {
    return;
  }
  const supplied = extractRoomPassword(request, url, body);
  if (!supplied) {
    throw new AvalonError(403, "ROOM_PASSWORD_REQUIRED", "\u8BE5\u623F\u95F4\u5DF2\u8BBE\u7F6E\u5BC6\u7801\uFF0C\u8BF7\u8F93\u5165\u623F\u95F4\u5BC6\u7801\u540E\u518D\u8BD5");
  }
  if (supplied !== state.password) {
    throw new AvalonError(403, "INVALID_PASSWORD", "\u623F\u95F4\u5BC6\u7801\u9519\u8BEF\uFF0C\u8BF7\u91CD\u65B0\u8F93\u5165");
  }
}
function extractActorParam(url, body) {
  if (body && typeof body.player === "string" && body.player.trim()) {
    return body.player;
  }
  const qp = url.searchParams.get("player");
  return qp && qp.trim() ? qp : void 0;
}
function toRoomSummary(state) {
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
    updatedAt: state.updatedAt
  };
}
function buildDocsPayload(origin) {
  return {
    ok: true,
    service: "avalon-judge",
    title: "\u963F\u74E6\u9686\u670D\u52A1\u7AEF\u5BA1\u5224\u7A0B\u5E8F HTTP API \u6587\u6863",
    baseUrl: origin,
    transport: "Pure HTTP JSON REST (\u65E0\u957F\u8FDE\u63A5 / \u65E0 WebSocket / \u65E0 SSE)",
    auth: "\u53EF\u9009\u623F\u95F4\u5BC6\u7801\u9274\u6743\uFF08X-Room-Password / body.password / ?password=\uFF09\uFF1B\u73A9\u5BB6\u4E0E\u623F\u4E3B\u6743\u9650\u901A\u8FC7 player \u6635\u79F0\u6807\u8BC6",
    endpoints: [
      { method: "GET", path: "/api/health", desc: "\u670D\u52A1\u5065\u5EB7\u68C0\u67E5" },
      { method: "GET", path: "/api/docs", desc: "\u83B7\u53D6\u672C\u63A5\u53E3\u4E0E\u89C4\u5219\u8BF4\u660E" },
      { method: "GET", path: "/api/rooms", desc: "\u83B7\u53D6\u6700\u8FD1\u6D3B\u8DC3\u623F\u95F4\u5217\u8868\uFF08\u81EA\u52A8\u6E05\u7406\u8D85\u8FC7 24 \u5C0F\u65F6\u623F\u95F4\uFF09" },
      {
        method: "POST",
        path: "/api/rooms",
        body: { roomId: "\u53EF\u9009\u81EA\u5B9A\u4E49\u623F\u95F4\u53F7", host: "\u53EF\u9009\u623F\u4E3B\u6635\u79F0", password: "\u53EF\u9009\u623F\u95F4\u5BC6\u7801\uFF08\u6700\u591A24\u5B57\u7B26\uFF09", config: "\u53EF\u9009\u914D\u7F6E\u5BF9\u8C61" },
        desc: "\u521B\u5EFA\u963F\u74E6\u9686\u623F\u95F4"
      },
      {
        method: "GET",
        path: "/api/rooms/:roomId/state?player=\u6635\u79F0",
        desc: "\u62C9\u53D6\u623F\u95F4\u516C\u5F00\u72B6\u6001\uFF1B\u82E5\u4F20 player \u4E14\u5DF2\u5F00\u5C40\uFF0C\u989D\u5916\u8FD4\u56DE\u8BE5\u73A9\u5BB6\u7684\u79C1\u4EBA\u89D2\u8272\u4E0E\u591C\u95F4\u89C6\u91CE"
      },
      {
        method: "GET",
        path: "/api/rooms/:roomId/judge",
        desc: "\u88C1\u5224\u4E0A\u5E1D\u89C6\u89D2\uFF08\u8FD4\u56DE\u5168\u573A\u8EAB\u4EFD\u3001\u5B9E\u65F6\u6295\u7968\u4E0E\u5386\u53F2\u4EFB\u52A1\u51FA\u7968\u8BE6\u60C5\uFF09"
      },
      {
        method: "POST",
        path: "/api/rooms/:roomId/join",
        body: { player: "\u6635\u79F0", password: "\u82E5\u8BBE\u5BC6\u7801\u9700\u63D0\u4F9B" },
        desc: "\u52A0\u5165\u623F\u95F4\uFF085-10\u4EBA\uFF0C\u4E25\u683C\u540C\u623F\u5F02\u540D\uFF1B\u5927\u5C0F\u5199/\u5168\u534A\u89D2\u91CD\u590D\u8FD4\u56DE 409 DUPLICATE_PLAYER_NAME\uFF09"
      },
      { method: "POST", path: "/api/rooms/:roomId/leave", body: { player: "\u6635\u79F0" }, desc: "\u79BB\u5F00\u623F\u95F4\uFF08\u7B49\u5F85\u9636\u6BB5\u6216\u672C\u5C40\u7ED3\u675F\u540E\uFF09" },
      {
        method: "POST",
        path: "/api/rooms/:roomId/kick",
        body: { player: "\u623F\u4E3B\u6635\u79F0", target: "\u88AB\u8E22\u73A9\u5BB6\u6635\u79F0" },
        desc: "\u623F\u4E3B\u5728\u7B49\u5F85\u9636\u6BB5\u8E22\u51FA\u6307\u5B9A\u73A9\u5BB6\uFF08\u4EC5\u623F\u4E3B\u53EF\u7528\uFF09"
      },
      {
        method: "POST",
        path: "/api/rooms/:roomId/config",
        body: { mode: "auto|custom", percival: true, morgana: true, mordred: false, oberon: false, ladyOfLake: false },
        desc: "\u4FEE\u6539\u5BF9\u5C40\u89D2\u8272\u4E0E\u6E56\u4E2D\u5973\u795E\u914D\u7F6E\uFF08\u4EC5\u7B49\u5F85\u9636\u6BB5\uFF09"
      },
      {
        method: "POST",
        path: "/api/rooms/:roomId/start",
        body: { player: "\u623F\u4E3B\u6635\u79F0", seed: "\u53EF\u9009\u968F\u673A\u79CD\u5B50", shuffleSeats: false },
        desc: "\u53D1\u724C\u5E76\u5F00\u59CB\u6E38\u620F\uFF08\u4EC5\u623F\u4E3B\u53EF\u7528\uFF0C\u9700 5-10 \u540D\u73A9\u5BB6\uFF09"
      },
      {
        method: "POST",
        path: "/api/rooms/:roomId/propose",
        body: { player: "\u961F\u957F\u6635\u79F0", team: ["\u73A9\u5BB6A", "\u73A9\u5BB6B"] },
        desc: "\u961F\u957F\u63D0\u540D\u672C\u8F6E\u51FA\u961F\u540D\u5355"
      },
      {
        method: "POST",
        path: "/api/rooms/:roomId/vote",
        body: { player: "\u6635\u79F0", approve: true },
        desc: '\u5168\u5458\u540C\u6B65\u6697\u6295\u662F\u5426\u540C\u610F\u51FA\u961F\uFF08\u5168\u5458\u6295\u5B8C\u524D\u5F7C\u6B64\u4E0D\u53EF\u89C1\uFF0C\u5168\u90E8\u6295\u7968\u540E\u7EDF\u4E00\u4EAE\u7968\u88C1\u51B3\uFF1B\u652F\u6301 approve: boolean \u6216 vote: "approve"|"reject"\uFF09'
      },
      {
        method: "POST",
        path: "/api/rooms/:roomId/quest",
        body: { player: "\u51FA\u961F\u73A9\u5BB6\u6635\u79F0", success: true },
        desc: '\u51FA\u961F\u6210\u5458\u79D8\u5BC6\u6267\u884C\u4EFB\u52A1\uFF08\u652F\u6301 success: boolean \u6216 action: "success"|"fail"\uFF0C\u597D\u4EBA\u53EA\u80FD\u6295\u6210\u529F\uFF09'
      },
      {
        method: "POST",
        path: "/api/rooms/:roomId/lady",
        body: { player: "\u6301\u6709\u8005\u6635\u79F0", target: "\u88AB\u67E5\u9A8C\u73A9\u5BB6\u6635\u79F0" },
        desc: "\u6E56\u4E2D\u5973\u795E\u67E5\u9A8C\u9635\u8425\uFF08\u7B2C 2/3/4 \u8F6E\u4EFB\u52A1\u540E\u89E6\u53D1\uFF0C\u82E5\u542F\u7528\uFF09"
      },
      {
        method: "POST",
        path: "/api/rooms/:roomId/assassinate",
        body: { player: "\u523A\u5BA2\u6635\u79F0", target: "\u76EE\u6807\u73A9\u5BB6\u6635\u79F0" },
        desc: "\u597D\u4EBA 3 \u80DC\u540E\uFF0C\u523A\u5BA2\u9009\u62E9\u4E00\u540D\u73A9\u5BB6\u523A\u6740\u6885\u6797"
      },
      {
        method: "POST",
        path: "/api/rooms/:roomId/reset",
        body: { player: "\u623F\u4E3B\u6635\u79F0", autoStart: false },
        desc: "\u91CD\u7F6E\u623F\u95F4\u81F3\u7B49\u5F85\u9636\u6BB5\uFF1BautoStart \u4E3A true \u65F6\u76F4\u63A5\u91CD\u6D17\u89D2\u8272\u5F00\u542F\u65B0\u4E00\u5C40\uFF08\u4EC5\u623F\u4E3B\u53EF\u7528\uFF09"
      },
      {
        method: "DELETE",
        path: "/api/rooms/:roomId",
        desc: "\u89E3\u6563\u5E76\u5F7B\u5E95\u5220\u9664\u623F\u95F4\u53CA\u5176\u72B6\u6001\uFF08\u4EC5\u623F\u4E3B\u53EF\u7528\uFF0C\u540C\u65F6\u652F\u6301 POST /api/rooms/:roomId/delete\uFF09"
      }
    ],
    rulesSummary: {
      playerRange: "5-10 \u4EBA",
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
              roles: summarizeRolePool(defaultAutoRoles(n))
            }
          ];
        })
      ),
      customModeRule: "\u81EA\u5B9A\u4E49\u6A21\u5F0F\u5FC5\u542B\u300C\u6885\u6797\u300D\u4E0E\u300C\u523A\u5BA2\u300D\uFF0C\u53EF\u6309\u597D\u4EBA/\u574F\u4EBA\u4EBA\u6570\u4E0A\u9650\u589E\u51CF\u6D3E\u897F\u7EF4\u5C14\u3001\u83AB\u7518\u5A1C\u3001\u83AB\u5FB7\u96F7\u5FB7\u3001\u5965\u4F2F\u4F26\uFF0C\u5176\u4F59\u7A7A\u4F4D\u81EA\u52A8\u7531\u300C\u4E9A\u745F\u7684\u5FE0\u81E3\u300D\u4E0E\u300C\u83AB\u5FB7\u96F7\u5FB7\u7684\u722A\u7259\u300D\u8865\u9F50\u3002",
      roles: Object.values(ROLE_INFO),
      flowSummary: [
        "1. \u5165\u5EA7\u4E0E\u914D\u724C\uFF1A5-10 \u4EBA\u5165\u5EA7\u540E\u5F00\u5C40\uFF0C\u4F7F\u7528\u52A0\u5BC6\u968F\u673A\u6570\u6D17\u724C\u53D1\u89D2\u8272\u5E76\u968F\u673A\u9996\u4EFB\u961F\u957F\uFF08\u82E5\u542F\u7528\u6E56\u4E2D\u5973\u795E\uFF0C\u521D\u59CB\u6301\u6709\u8005\u4E3A\u9996\u4EFB\u961F\u957F\u53F3\u4FA7\u73A9\u5BB6\uFF0C\u5373\u5EA7\u4F4D\u53F7 -1\uFF09\u3002",
        "2. \u591C\u95F4\u89C6\u91CE\uFF1A\u6885\u6797\u89C1\u9664\u83AB\u5FB7\u96F7\u5FB7\u5916\u5168\u90E8\u574F\u4EBA\uFF1B\u6D3E\u897F\u7EF4\u5C14\u89C1\u6885\u6797\u4E0E\u83AB\u7518\u5A1C\u5019\u9009\uFF1B\u574F\u4EBA\u9664\u5965\u4F2F\u4F26\u5916\u4E92\u8BA4\uFF1B\u5FE0\u81E3\u4E0E\u5965\u4F2F\u4F26\u65E0\u89C6\u91CE\u3002",
        "3. \u961F\u957F\u7EC4\u961F\uFF08team_select\uFF09\u4E0E\u5168\u5458\u516C\u6295\uFF08team_vote\uFF09\uFF1A\u4E25\u683C\u8FC7\u534A\u8D5E\u6210\u65B9\u53EF\u901A\u8FC7\u53D1\u8F66\uFF08\u5E73\u7968\u7B97\u5426\u51B3\uFF09\uFF1B\u540C\u4E00\u8F6E\u8FDE\u7EED 5 \u6B21\u6D41\u5C40\u574F\u4EBA\u76F4\u63A5\u83B7\u80DC\u3002",
        "4. \u79D8\u5BC6\u6267\u884C\u4EFB\u52A1\uFF08quest_vote\uFF09\uFF1A\u597D\u4EBA\u53EA\u80FD\u6295\u4EFB\u52A1\u6210\u529F\uFF1B7 \u4EBA\u53CA\u4EE5\u4E0A\u7B2C 4 \u8F6E\u9700 2 \u5F20\u5931\u8D25\u624D\u5224\u5B9A\u4EFB\u52A1\u5931\u8D25\uFF0C\u5176\u4F59\u8F6E\u6B21 1 \u5931\u8D25\u5373\u5931\u8D25\u3002",
        "5. \u6E56\u4E2D\u5973\u795E\uFF08lady_inspect\uFF0C\u82E5\u5F00\u542F\uFF09\uFF1A\u7B2C 2/3/4 \u8F6E\u4EFB\u52A1\u7ED3\u675F\u540E\uFF0C\u6301\u6709\u8005\u53EF\u67E5\u9A8C\u4E00\u540D\u672A\u66FE\u6301\u6709\u8FC7\u5973\u795E\u7684\u73A9\u5BB6\u9635\u8425\u5E76\u5C06\u5973\u795E\u79FB\u4EA4\u7ED9\u4ED6\u3002",
        "6. \u523A\u5BA2\u523A\u6740\uFF08assassinate\uFF09\uFF1A\u597D\u4EBA\u7387\u5148\u5B8C\u6210 3 \u6B21\u4EFB\u52A1\u540E\uFF0C\u523A\u5BA2\u9009\u62E9\u4E00\u540D\u73A9\u5BB6\u523A\u6740\uFF1B\u523A\u4E2D\u6885\u6797\u5219\u574F\u4EBA\u9006\u8F6C\u83B7\u80DC\uFF0C\u5426\u5219\u597D\u4EBA\u83B7\u80DC\u3002"
      ]
    }
  };
}
function applyRoomAction(state, action, body) {
  const viewer = typeof body.player === "string" ? body.player : void 0;
  switch (action) {
    case "join":
      joinPlayer(state, body.player);
      return { viewer };
    case "leave":
      leavePlayer(state, body.player);
      return {};
    case "kick":
      kickPlayer(state, body.player, body.target);
      return { viewer };
    case "config": {
      const patch = extractConfigPatch(body.config ?? body) ?? {};
      updateConfig(state, patch);
      return { viewer };
    }
    case "start": {
      const seed = typeof body.seed === "string" ? body.seed : void 0;
      const shuffleSeats = typeof body.shuffleSeats === "boolean" ? body.shuffleSeats : false;
      startGame(state, { actor: body.player, seed, shuffleSeats });
      return { viewer };
    }
    case "propose":
      proposeTeam(state, body.player, body.team);
      return { viewer };
    case "vote": {
      const approve = parseTeamVote(body);
      submitTeamVote(state, body.player, approve);
      return { viewer };
    }
    case "quest": {
      const success = parseQuestVote(body);
      submitQuestVote(state, body.player, success);
      return { viewer };
    }
    case "lady":
      submitLadyInspect(state, body.player, body.target);
      return { viewer };
    case "assassinate":
      submitAssassinate(state, body.player, body.target);
      return { viewer };
    case "reset": {
      const autoStart = body.autoStart === true;
      const seed = typeof body.seed === "string" ? body.seed : void 0;
      const shuffleSeats = typeof body.shuffleSeats === "boolean" ? body.shuffleSeats : false;
      resetRoom(state, { actor: body.player, autoStart, seed, shuffleSeats });
      return { viewer };
    }
    default:
      throw new AvalonError(404, "NOT_FOUND", "API \u8DEF\u5F84\u4E0D\u5B58\u5728");
  }
}

// src/edgeone-handler.ts
var ROOM_PREFIX = "rooms/";
var VOTE_PREFIX = "votes/";
var BLOB_CONCURRENCY = 10;
var FALLBACK_PUBLIC_ORIGIN = "https://avalon.androidftp.top";
var VALID_HOST_PATTERN = /^[a-z0-9.-]+(:\d{1,5})?$/i;
var textEncoder = new TextEncoder();
var textDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
var roomQueues = /* @__PURE__ */ new Map();
function getRoomStore() {
  return getStore({ name: "avalon-judge", consistency: "strong" });
}
function roomKey(roomId) {
  return `${ROOM_PREFIX}${roomId}.json`;
}
function votePrefix(roomId, epoch) {
  return `${VOTE_PREFIX}${roomId}/${epoch}/`;
}
function encodePlayerKey(name) {
  const bytes = textEncoder.encode(name);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}
function decodePlayerKey(hex) {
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
function ballotKey(roomId, epoch, playerName) {
  return `${votePrefix(roomId, epoch)}${encodePlayerKey(playerName)}.json`;
}
function getVoteEpoch(state) {
  if (state.phase !== "team_vote" && state.phase !== "quest_vote") {
    return null;
  }
  const phaseSeq = state.events[state.events.length - 1]?.seq ?? 0;
  return `${state.createdAt}-${state.phase}-${phaseSeq}`;
}
function normalizeApiPath(pathname) {
  let path = pathname.replace(/\/+$/, "") || "/";
  if (path !== "/api" && !path.startsWith("/api/")) {
    path = path === "/" ? "/api" : `/api${path}`;
  }
  return path;
}
function isInternalGatewayHost(host) {
  return /(^|\.)qcloudteo\.com(:\d+)?$/i.test(host);
}
function isLocalHost(host) {
  return /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/i.test(host);
}
function formatOriginFromHost(host) {
  const clean = host.trim();
  if (!clean || !VALID_HOST_PATTERN.test(clean) || isInternalGatewayHost(clean)) {
    return null;
  }
  return `${isLocalHost(clean) ? "http" : "https"}://${clean}`;
}
function resolvePublicOrigin(request, url, env) {
  const configured = env?.PUBLIC_ORIGIN?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
    }
  }
  const eoPagesHost = request.headers.get("eo-pages-host");
  if (eoPagesHost) {
    const origin = formatOriginFromHost(eoPagesHost.split(",")[0]);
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
function runRoomSerialized(roomId, fn) {
  const prev = roomQueues.get(roomId) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const tail = next.then(
    () => void 0,
    () => void 0
  );
  roomQueues.set(roomId, tail);
  void tail.finally(() => {
    if (roomQueues.get(roomId) === tail) {
      roomQueues.delete(roomId);
    }
  });
  return next;
}
async function mapWithConcurrency(items, limit, fn) {
  if (items.length === 0) return [];
  const results = new Array(items.length);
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
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isValidRoomState(value) {
  if (!isPlainObject(value)) return false;
  return typeof value.roomId === "string" && value.roomId.length > 0 && typeof value.phase === "string" && typeof value.createdAt === "number" && Number.isFinite(value.createdAt) && typeof value.updatedAt === "number" && Number.isFinite(value.updatedAt) && typeof value.version === "number" && Number.isFinite(value.version) && Array.isArray(value.players) && Array.isArray(value.questHistory) && Array.isArray(value.proposalHistory) && Array.isArray(value.events) && isPlainObject(value.teamVotes) && isPlainObject(value.questVotes);
}
function isValidBallotRecord(value) {
  return isPlainObject(value) && typeof value.player === "string" && typeof value.value === "boolean";
}
async function readJsonBlob(store, key, guard) {
  const text = await store.get(key, { type: "text" });
  if (text === null) {
    return null;
  }
  let parsed;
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
async function purgeVoteBlobs(store, roomId) {
  try {
    const { blobs } = await store.list({ prefix: `${VOTE_PREFIX}${roomId}/` });
    await mapWithConcurrency(
      blobs,
      BLOB_CONCURRENCY,
      (b) => store.delete(b.key).catch(() => void 0)
    );
  } catch {
  }
}
async function purgeRoomBlobs(store, roomId) {
  await Promise.all([
    store.delete(roomKey(roomId)).catch(() => void 0),
    purgeVoteBlobs(store, roomId)
  ]);
}
async function loadRawRoom(store, roomId) {
  const state = await readJsonBlob(store, roomKey(roomId), isValidRoomState);
  if (!state) {
    return void 0;
  }
  if (Date.now() - state.updatedAt > ROOM_TTL_MS) {
    await purgeRoomBlobs(store, roomId);
    return void 0;
  }
  return state;
}
function decodeBallotPlayer(key, prefix) {
  if (!key.startsWith(prefix) || !key.endsWith(".json")) {
    return null;
  }
  const encoded = key.slice(prefix.length, -5);
  return decodePlayerKey(encoded);
}
async function hydrateVotes(store, state, depth = 0) {
  const epoch = getVoteEpoch(state);
  if (!epoch) {
    return state;
  }
  const prefix = votePrefix(state.roomId, epoch);
  const { blobs } = await store.list({ prefix });
  const existingVotes = state.phase === "team_vote" ? state.teamVotes : state.questVotes;
  const missingKeys = [];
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
  const seatOrder = /* @__PURE__ */ new Map();
  state.players.forEach((p, idx) => seatOrder.set(p.name, idx));
  const validBallots = rawBallots.filter((b) => b !== null).sort((a, b) => {
    const timeDiff = (typeof a.ts === "number" ? a.ts : 0) - (typeof b.ts === "number" ? b.ts : 0);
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
    const ts = typeof ballot.ts === "number" ? ballot.ts : Date.now();
    if (merged.phase === "team_vote") {
      const isPlayer = merged.players.some((p) => p.name === ballot.player);
      if (isPlayer && !Object.prototype.hasOwnProperty.call(merged.teamVotes, ballot.player)) {
        submitTeamVote(merged, ballot.player, ballot.value, ts);
        replayed = true;
      }
    } else if (merged.phase === "quest_vote") {
      const isOnTeam = merged.proposedTeam.includes(ballot.player);
      if (isOnTeam && !Object.prototype.hasOwnProperty.call(merged.questVotes, ballot.player)) {
        try {
          submitQuestVote(merged, ballot.player, ballot.value, ts);
          replayed = true;
        } catch {
        }
      }
    }
  }
  if (!replayed) {
    return state;
  }
  const latest = await loadRawRoom(store, merged.roomId);
  if (!latest) {
    return void 0;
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
async function loadRoom(store, roomId) {
  const raw = await loadRawRoom(store, roomId);
  if (!raw) {
    return void 0;
  }
  return hydrateVotes(store, raw);
}
async function requireRoom(store, roomId) {
  const state = await loadRoom(store, roomId);
  if (!state) {
    throw new AvalonError(404, "ROOM_NOT_FOUND", "\u623F\u95F4\u4E0D\u5B58\u5728\u6216\u5DF2\u8FC7\u671F");
  }
  return state;
}
async function handleListRooms(store) {
  const now = Date.now();
  const { blobs } = await store.list({ prefix: ROOM_PREFIX });
  const roomBlobs = blobs.filter((b) => b.key.endsWith(".json"));
  const rawRooms = await mapWithConcurrency(roomBlobs, BLOB_CONCURRENCY, async (b) => {
    try {
      return await readJsonBlob(store, b.key, isValidRoomState);
    } catch (err) {
      console.error(`Failed to read room blob ${b.key}:`, err);
      return null;
    }
  });
  const expiredIds = [];
  const active = [];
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
async function handleCreateRoom(store, request) {
  const body = await readJsonBody(request);
  const host = typeof body.host === "string" ? body.host : void 0;
  const config = extractConfigPatch(body.config);
  const customRoomId = body.roomId !== void 0 && body.roomId !== "" ? normalizeRoomId(body.roomId) : null;
  if (customRoomId) {
    return runRoomSerialized(customRoomId, async () => {
      const existing = await loadRawRoom(store, customRoomId);
      if (existing) {
        throw new AvalonError(409, "ROOM_EXISTS", `\u623F\u95F4 ${existing.roomId} \u5DF2\u5B58\u5728`);
      }
      const state = createRoomState(customRoomId, {
        host,
        password: body.password,
        config
      });
      await purgeVoteBlobs(store, customRoomId);
      await store.setJSON(roomKey(customRoomId), state);
      return jsonResponse(
        {
          ok: true,
          roomId: state.roomId,
          state: buildPublicView(state, state.host ?? void 0)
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
        config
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
          state: buildPublicView(created, created.host ?? void 0)
        },
        201
      );
    }
  }
  throw new AvalonError(503, "ROOM_ALLOCATION_FAILED", "\u751F\u6210\u968F\u673A\u623F\u95F4\u53F7\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5");
}
async function handleDeleteRoom(store, roomId, request, url) {
  return runRoomSerialized(roomId, async () => {
    const existing = await loadRawRoom(store, roomId);
    if (!existing) {
      throw new AvalonError(404, "ROOM_NOT_FOUND", "\u623F\u95F4\u4E0D\u5B58\u5728\u6216\u5DF2\u88AB\u5220\u9664");
    }
    const body = request.method === "GET" || request.method === "HEAD" ? {} : await readJsonBody(request);
    assertRoomPassword(existing, request, url, body);
    assertCanDeleteRoom(existing, extractActorParam(url, body));
    await store.delete(roomKey(roomId));
    await purgeVoteBlobs(store, roomId);
    return jsonResponse({
      ok: true,
      deleted: true,
      roomId: existing.roomId
    });
  });
}
async function handleConcurrentVote(store, roomId, action, request, url) {
  return runRoomSerialized(roomId, async () => {
    const current = await requireRoom(store, roomId);
    const body = await readJsonBody(request);
    assertRoomPassword(current, request, url, body);
    const voteBool = action === "vote" ? parseTeamVote(body) : parseQuestVote(body);
    const cleanPlayer = normalizePlayerName(body.player);
    const probe = structuredClone(current);
    if (action === "vote") {
      submitTeamVote(probe, cleanPlayer, voteBool);
    } else {
      submitQuestVote(probe, cleanPlayer, voteBool);
    }
    const epoch = getVoteEpoch(current);
    if (!epoch) {
      throw new AvalonError(409, "INVALID_PHASE", "\u5F53\u524D\u9636\u6BB5\u65E0\u6CD5\u63D0\u4EA4\u6295\u7968");
    }
    const key = ballotKey(roomId, epoch, cleanPlayer);
    const record = {
      player: cleanPlayer,
      value: voteBool,
      ts: Date.now()
    };
    await store.setJSON(key, record);
    const updated = await loadRoom(store, roomId);
    if (!updated) {
      await store.delete(key).catch(() => void 0);
      throw new AvalonError(404, "ROOM_NOT_FOUND", "\u623F\u95F4\u4E0D\u5B58\u5728\u6216\u5DF2\u8FC7\u671F");
    }
    return jsonResponse({
      ok: true,
      state: buildPublicView(updated, cleanPlayer)
    });
  });
}
async function handleStandardAction(store, roomId, action, request, url) {
  return runRoomSerialized(roomId, async () => {
    const current = await requireRoom(store, roomId);
    const state = structuredClone(current);
    const body = await readJsonBody(request);
    assertRoomPassword(state, request, url, body);
    const { viewer } = applyRoomAction(state, action, body);
    await store.setJSON(roomKey(roomId), state);
    if (action === "reset") {
      await purgeVoteBlobs(store, roomId);
    }
    return jsonResponse({
      ok: true,
      state: buildPublicView(state, viewer)
    });
  });
}
async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  try {
    const url = new URL(request.url);
    const path = normalizeApiPath(url.pathname);
    if (path === "/api/health") {
      if (request.method === "HEAD") {
        return new Response(null, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            ...CORS_HEADERS
          }
        });
      }
      if (request.method === "GET") {
        return jsonResponse({
          ok: true,
          service: "avalon-judge",
          timestamp: Date.now(),
          noLongConnections: true,
          authRequired: false
        });
      }
    }
    if (request.method === "GET" && path === "/api/docs") {
      return jsonResponse(buildDocsPayload(resolvePublicOrigin(request, url, context.env)));
    }
    const store = getRoomStore();
    if (request.method === "GET" && path === "/api/rooms") {
      return await handleListRooms(store);
    }
    if (request.method === "POST" && path === "/api/rooms") {
      return await handleCreateRoom(store, request);
    }
    const deleteRoomMatch = /^\/api\/rooms\/([^/]+)$/.exec(path);
    if (request.method === "DELETE" && deleteRoomMatch) {
      const roomId = normalizeRoomId(decodeRoomParam(deleteRoomMatch[1]));
      return await handleDeleteRoom(store, roomId, request, url);
    }
    const roomMatch = /^\/api\/rooms\/([^/]+)\/(state|judge|join|leave|kick|config|start|propose|vote|quest|lady|assassinate|reset|delete)$/.exec(
      path
    );
    if (roomMatch) {
      const roomId = normalizeRoomId(decodeRoomParam(roomMatch[1]));
      const action = roomMatch[2];
      if (action === "state") {
        if (request.method !== "GET") {
          throw new AvalonError(405, "METHOD_NOT_ALLOWED", "\u4E0D\u652F\u6301\u7684 HTTP \u65B9\u6CD5");
        }
        return await runRoomSerialized(roomId, async () => {
          const state = await requireRoom(store, roomId);
          assertRoomPassword(state, request, url);
          const player = url.searchParams.get("player") ?? void 0;
          return jsonResponse({
            ok: true,
            state: buildPublicView(state, player)
          });
        });
      }
      if (action === "judge") {
        if (request.method !== "GET") {
          throw new AvalonError(405, "METHOD_NOT_ALLOWED", "\u4E0D\u652F\u6301\u7684 HTTP \u65B9\u6CD5");
        }
        return await runRoomSerialized(roomId, async () => {
          const state = await requireRoom(store, roomId);
          assertRoomPassword(state, request, url);
          return jsonResponse({
            ok: true,
            state: buildJudgeView(state)
          });
        });
      }
      if (action === "delete") {
        if (request.method !== "DELETE" && request.method !== "POST") {
          throw new AvalonError(405, "METHOD_NOT_ALLOWED", "\u4E0D\u652F\u6301\u7684 HTTP \u65B9\u6CD5");
        }
        return await handleDeleteRoom(store, roomId, request, url);
      }
      if (request.method !== "POST") {
        throw new AvalonError(405, "METHOD_NOT_ALLOWED", "\u4E0D\u652F\u6301\u7684 HTTP \u65B9\u6CD5");
      }
      if (action === "vote" || action === "quest") {
        return await handleConcurrentVote(store, roomId, action, request, url);
      }
      return await handleStandardAction(store, roomId, action, request, url);
    }
    return jsonResponse({ ok: false, code: "NOT_FOUND", error: "API \u8DEF\u5F84\u4E0D\u5B58\u5728" }, 404);
  } catch (err) {
    return errorResponse(err);
  }
}
export {
  onRequest
};
