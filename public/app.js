'use strict';

const STORAGE_NICKNAME_KEY = 'avalon_judge_nickname';
const STORAGE_AUTOREFRESH_KEY = 'avalon_judge_autorefresh';
const SESSION_JOINED_ROOMS_KEY = 'avalon_judge_joined_rooms';
const SESSION_ROOM_PASSWORDS_KEY = 'avalon_judge_room_passwords';
const IDLE_AUTO_PAUSE_MS = 20 * 60 * 1000;

function getRoomPasswords() {
  try {
    const raw = sessionStorage.getItem(SESSION_ROOM_PASSWORDS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function getRoomPassword(roomId) {
  const cleanRoom = String(roomId || '').trim().toUpperCase();
  if (!cleanRoom) return '';
  return getRoomPasswords()[cleanRoom] || '';
}

function rememberRoomPassword(roomId, password) {
  const cleanRoom = String(roomId || '').trim().toUpperCase();
  const cleanPw = String(password || '').replace(/[\u200B\u200C\uFEFF]/g, '').trim();
  if (!cleanRoom || !cleanPw) return;
  try {
    const map = getRoomPasswords();
    map[cleanRoom] = cleanPw;
    sessionStorage.setItem(SESSION_ROOM_PASSWORDS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

function forgetRoomPassword(roomId) {
  const cleanRoom = String(roomId || '').trim().toUpperCase();
  if (!cleanRoom) return;
  try {
    const map = getRoomPasswords();
    if (Object.prototype.hasOwnProperty.call(map, cleanRoom)) {
      delete map[cleanRoom];
      sessionStorage.setItem(SESSION_ROOM_PASSWORDS_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore storage errors
  }
}

function encodePasswordHeaders(password) {
  const clean = String(password ?? '').replace(/[\u200B\u200C\uFEFF]/g, '').trim();
  if (!clean) return {};
  return {
    'X-Room-Password': encodeURIComponent(clean),
    'X-Room-Password-Encoded': '1',
  };
}

function getJoinedRooms() {
  try {
    const raw = sessionStorage.getItem(SESSION_JOINED_ROOMS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function rememberJoinedRoom(roomId, playerName) {
  const cleanRoom = String(roomId || '').trim().toUpperCase();
  const cleanPlayer = String(playerName || '').trim();
  if (!cleanRoom || !cleanPlayer) return;
  try {
    const map = getJoinedRooms();
    map[cleanRoom] = cleanPlayer;
    sessionStorage.setItem(SESSION_JOINED_ROOMS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / disabled errors
  }
}

function forgetJoinedRoom(roomId) {
  const cleanRoom = String(roomId || '').trim().toUpperCase();
  if (!cleanRoom) return;
  try {
    const map = getJoinedRooms();
    if (Object.prototype.hasOwnProperty.call(map, cleanRoom)) {
      delete map[cleanRoom];
      sessionStorage.setItem(SESSION_JOINED_ROOMS_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore storage errors
  }
}

function normalizePlayerKey(name) {
  return String(name ?? '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function findPlayerByKey(players, candidate) {
  const key = normalizePlayerKey(candidate);
  if (!key || !Array.isArray(players)) return null;
  return players.find((p) => normalizePlayerKey(p.name) === key) || null;
}

function suggestUniqueNickname(players, prefix = '玩家') {
  const taken = new Set((players || []).map((p) => normalizePlayerKey(p.name)));
  let idx = 1;
  while (idx <= 50) {
    const candidate = `${prefix}${idx}`;
    if (!taken.has(normalizePlayerKey(candidate))) {
      return candidate;
    }
    idx += 1;
  }
  return `玩家_${Date.now().toString(36).slice(-4)}`;
}

const ROLE_IMAGE_MAP = {
  merlin: '/roles/merlin.webp',
  percival: '/roles/percival.webp',
  servant: '/roles/servant.webp',
  assassin: '/roles/assassin.webp',
  morgana: '/roles/morgana.webp',
  mordred: '/roles/mordred.webp',
  oberon: '/roles/oberon.webp',
  minion: '/roles/minion.webp',
  lady: '/roles/lady.webp',
};

function getRoleImage(role) {
  return Object.prototype.hasOwnProperty.call(ROLE_IMAGE_MAP, role) ? ROLE_IMAGE_MAP[role] : '';
}

const appState = {
  roomId: null,
  homeNickname: localStorage.getItem(STORAGE_NICKNAME_KEY) || '玩家1',
  playerName: localStorage.getItem(STORAGE_NICKNAME_KEY) || '玩家1',
  roomState: null,
  showIdentity: false,
  selectedTeam: [],
  selectedTarget: '',
  activeTab: 'proposals',
  autoRefresh: localStorage.getItem(STORAGE_AUTOREFRESH_KEY) !== 'false',
  pollTimer: null,
  unchangedPolls: 0,
  lastActivityAt: Date.now(),
  lastWakeFetchAt: 0,
  pollPausedIdle: false,
  currentPollIntervalMs: 3000,
  isFetching: false,
  activeFetchSeq: 0,
  isSubmitting: false,
  latestStateSeq: 0,
  judgeConfirmed: false,
  nameConflictNotice: '',
  suggestedSeatName: '',
};

const el = {
  appShell: document.querySelector('.app-shell'),
  toastBanner: document.getElementById('toastBanner'),
  homeView: document.getElementById('homeView'),
  roomView: document.getElementById('roomView'),
  nicknameInput: document.getElementById('nicknameInput'),
  customRoomIdInput: document.getElementById('customRoomIdInput'),
  createPasswordInput: document.getElementById('createPasswordInput'),
  createRoomBtn: document.getElementById('createRoomBtn'),
  joinRoomIdInput: document.getElementById('joinRoomIdInput'),
  joinPasswordInput: document.getElementById('joinPasswordInput'),
  joinRoomBtn: document.getElementById('joinRoomBtn'),
  refreshRoomsBtn: document.getElementById('refreshRoomsBtn'),
  roomsList: document.getElementById('roomsList'),

  roomCodeText: document.getElementById('roomCodeText'),
  phaseBadge: document.getElementById('phaseBadge'),
  playerCountBadge: document.getElementById('playerCountBadge'),
  roomLockBadge: document.getElementById('roomLockBadge'),
  currentPlayerBadge: document.getElementById('currentPlayerBadge'),
  copyInviteBtn: document.getElementById('copyInviteBtn'),
  perspectiveSelect: document.getElementById('perspectiveSelect'),
  roomMoreMenu: document.getElementById('roomMoreMenu'),
  autoRefreshToggle: document.getElementById('autoRefreshToggle'),
  autoRefreshLabel: document.getElementById('autoRefreshLabel'),
  manualRefreshBtn: document.getElementById('manualRefreshBtn'),
  pollPausedBanner: document.getElementById('pollPausedBanner'),
  resumePollBtn: document.getElementById('resumePollBtn'),
  openRulesInRoomBtn: document.getElementById('openRulesInRoomBtn'),
  openJudgeBtn: document.getElementById('openJudgeBtn'),
  deleteMenuDivider: document.getElementById('deleteMenuDivider'),
  deleteCurrentRoomBtn: document.getElementById('deleteCurrentRoomBtn'),
  backHomeBtn: document.getElementById('backHomeBtn'),

  scoreSummaryText: document.getElementById('scoreSummaryText'),
  inGameRolesText: document.getElementById('inGameRolesText'),
  rejectTrackDots: document.getElementById('rejectTrackDots'),
  rejectTrackText: document.getElementById('rejectTrackText'),
  questTrack: document.getElementById('questTrack'),

  identityHeadBar: document.getElementById('identityHeadBar'),
  identitySummary: document.getElementById('identitySummary'),
  toggleIdentityBtn: document.getElementById('toggleIdentityBtn'),
  identityBody: document.getElementById('identityBody'),
  actionTitle: document.getElementById('actionTitle'),
  versionBadge: document.getElementById('versionBadge'),
  actionBody: document.getElementById('actionBody'),

  ladyStatusText: document.getElementById('ladyStatusText'),
  playersList: document.getElementById('playersList'),
  historyPanel: document.getElementById('historyPanel'),

  judgeModal: document.getElementById('judgeModal'),
  closeJudgeBtn: document.getElementById('closeJudgeBtn'),
  judgeModalWarning: document.getElementById('judgeModalWarning'),
  confirmRevealJudgeBtn: document.getElementById('confirmRevealJudgeBtn'),
  judgeModalContent: document.getElementById('judgeModalContent'),

  openRulesBtn: document.getElementById('openRulesBtn'),
  openRulesFromHomeBtn: document.getElementById('openRulesFromHomeBtn'),
  rulesModal: document.getElementById('rulesModal'),
  closeRulesBtn: document.getElementById('closeRulesBtn'),

  passwordModal: document.getElementById('passwordModal'),
  passwordModalTitle: document.getElementById('passwordModalTitle'),
  passwordModalDesc: document.getElementById('passwordModalDesc'),
  passwordModalInput: document.getElementById('passwordModalInput'),
  passwordModalError: document.getElementById('passwordModalError'),
  confirmPasswordBtn: document.getElementById('confirmPasswordBtn'),
  cancelPasswordBtn: document.getElementById('cancelPasswordBtn'),
  closePasswordBtn: document.getElementById('closePasswordBtn'),
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTime(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleTimeString('zh-CN', { hour12: false });
  } catch {
    return '';
  }
}

let toastTimer = null;
function showToast(message, type = 'info') {
  el.toastBanner.textContent = message;
  el.toastBanner.className = `toast ${type}`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toastBanner.classList.add('hidden');
  }, 3600);
}

function extractRoomIdFromApiPath(path) {
  const m = /^\/api\/rooms\/([^/?]+)/.exec(String(path || ''));
  if (!m) return '';
  try {
    return decodeURIComponent(m[1]).trim().toUpperCase();
  } catch {
    return '';
  }
}

async function apiFetch(path, options = {}) {
  const targetRoomId = options.roomId || extractRoomIdFromApiPath(path);
  const autoPwHeaders =
    options.password !== undefined
      ? encodePasswordHeaders(options.password)
      : targetRoomId
        ? encodePasswordHeaders(getRoomPassword(targetRoomId))
        : {};
  const fetchOptions = {
    method: options.method || 'GET',
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...autoPwHeaders,
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  };
  const res = await fetch(path, fetchOptions);
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || !data.ok) {
    const err = new Error(data.error || `请求失败 (${res.status})`);
    err.status = res.status;
    err.code = data.code || '';
    throw err;
  }
  return data;
}

let activePasswordResolver = null;
function closePasswordModal(result = null) {
  if (el.passwordModal) el.passwordModal.classList.add('hidden');
  const resolver = activePasswordResolver;
  activePasswordResolver = null;
  if (resolver) resolver(result);
}

function openPasswordModal({ roomId, message, errorMessage = '' } = {}) {
  if (!el.passwordModal) return Promise.resolve(null);
  if (activePasswordResolver) {
    activePasswordResolver(null);
    activePasswordResolver = null;
  }
  el.passwordModalTitle.textContent = roomId ? `房间 ${roomId} 需要密码` : '输入房间密码';
  el.passwordModalDesc.textContent = message || '该房间已设置密码，验证后即可继续操作。';
  el.passwordModalInput.value = '';
  if (errorMessage) {
    el.passwordModalError.textContent = errorMessage;
    el.passwordModalError.classList.remove('hidden');
  } else {
    el.passwordModalError.textContent = '';
    el.passwordModalError.classList.add('hidden');
  }
  el.passwordModal.classList.remove('hidden');
  setTimeout(() => {
    el.passwordModalInput?.focus();
  }, 20);
  return new Promise((resolve) => {
    activePasswordResolver = resolve;
  });
}

function submitPasswordModal() {
  const val = el.passwordModalInput ? el.passwordModalInput.value.trim() : '';
  if (!val) {
    el.passwordModalError.textContent = '请输入房间密码';
    el.passwordModalError.classList.remove('hidden');
    el.passwordModalInput?.focus();
    return;
  }
  closePasswordModal(val);
}

function syncUrlRoom(roomId) {
  const url = new URL(window.location.href);
  if (roomId) {
    url.searchParams.set('room', roomId);
  } else {
    url.searchParams.delete('room');
  }
  window.history.replaceState({}, '', url.toString());
}

function setHomeNickname(name) {
  const clean = String(name || '').trim();
  if (!clean) return;
  appState.homeNickname = clean;
  appState.playerName = clean;
  localStorage.setItem(STORAGE_NICKNAME_KEY, clean);
  if (el.nicknameInput.value.trim() !== clean) {
    el.nicknameInput.value = clean;
  }
}

function setActivePerspective(name) {
  appState.playerName = String(name || '').trim();
}

function buildStateUrl(roomId, playerName) {
  const cleanPlayer = String(playerName || '').trim();
  const qs = cleanPlayer ? `?player=${encodeURIComponent(cleanPlayer)}` : '';
  return `/api/rooms/${encodeURIComponent(roomId)}/state${qs}`;
}

function computeNextPollDelayMs() {
  const phase = appState.roomState?.phase;
  const n = appState.unchangedPolls;
  if (phase === 'finished') {
    return n === 0 ? 8000 : 20000;
  }
  if (phase === 'team_vote' || phase === 'quest_vote') {
    if (n < 4) return 3000;
    if (n < 10) return 5000;
    return 10000;
  }
  if (n < 3) return 3000;
  if (n < 7) return 6000;
  if (n < 14) return 10000;
  return 15000;
}

function updatePollingUi() {
  const pausedInRoom = Boolean(appState.roomId && appState.pollPausedIdle && appState.autoRefresh);
  if (el.pollPausedBanner) {
    el.pollPausedBanner.classList.toggle('hidden', !pausedInRoom);
  }
  if (el.manualRefreshBtn) {
    el.manualRefreshBtn.classList.toggle('is-paused', pausedInRoom);
  }
  if (el.autoRefreshLabel) {
    if (!appState.autoRefresh) {
      el.autoRefreshLabel.textContent = '智能刷新（已关闭）';
    } else if (appState.pollPausedIdle) {
      el.autoRefreshLabel.textContent = '智能刷新（已暂停）';
    } else {
      el.autoRefreshLabel.textContent = `智能刷新 (${Math.round(appState.currentPollIntervalMs / 1000)}s)`;
    }
  }
}

function stopPolling() {
  if (appState.pollTimer) {
    clearTimeout(appState.pollTimer);
    appState.pollTimer = null;
  }
}

function scheduleNextPoll() {
  stopPolling();
  if (!appState.roomId || !appState.autoRefresh || document.hidden || activePasswordResolver) {
    updatePollingUi();
    return;
  }
  if (Date.now() - appState.lastActivityAt >= IDLE_AUTO_PAUSE_MS) {
    appState.pollPausedIdle = true;
    updatePollingUi();
    return;
  }
  const delay = computeNextPollDelayMs();
  appState.currentPollIntervalMs = delay;
  appState.pollPausedIdle = false;
  updatePollingUi();
  const scheduledRoom = appState.roomId;
  appState.pollTimer = setTimeout(async () => {
    appState.pollTimer = null;
    if (
      appState.roomId !== scheduledRoom ||
      !appState.autoRefresh ||
      document.hidden ||
      activePasswordResolver
    ) {
      return;
    }
    if (!appState.isFetching && !appState.isSubmitting) {
      await refreshRoomState({ silent: true });
    } else {
      scheduleNextPoll();
    }
  }, delay);
}

function resetPollingCadence() {
  appState.unchangedPolls = 0;
  appState.lastActivityAt = Date.now();
  appState.pollPausedIdle = false;
  scheduleNextPoll();
}

function startPolling() {
  resetPollingCadence();
}

async function loadRoomsList() {
  try {
    const data = await apiFetch('/api/rooms');
    renderRoomsList(data.rooms || []);
  } catch (err) {
    el.roomsList.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
  }
}

function renderRoomsList(rooms) {
  if (!rooms.length) {
    el.roomsList.innerHTML = '<div class="empty-state">暂无活跃房间，点击左侧创建一个新房间吧</div>';
    return;
  }
  const joined = getJoinedRooms();
  el.roomsList.innerHTML = rooms
    .map((r) => {
      const canDissolve = !r.host || joined[r.roomId] === r.host;
      return `
      <div class="room-row">
        <div class="room-row-info">
          <div>
            <strong>${escapeHtml(r.roomId)}</strong>
            <span class="pill pill-muted">${escapeHtml(r.phaseLabel)}</span>
            ${r.hasPassword ? '<span class="pill pill-muted" title="已设置密码">密码</span>' : ''}
          </div>
          <div class="muted-text">
            ${r.host ? `房主 ${escapeHtml(r.host)} · ` : ''}${r.playerCount} 人 · 好人 ${r.goodWins} : ${r.evilWins} 坏人 · 更新于 ${escapeHtml(formatTime(r.updatedAt))}
          </div>
        </div>
        <div class="room-row-actions">
          <button class="btn btn-secondary btn-sm enter-room-btn" type="button" data-room-id="${escapeHtml(r.roomId)}">
            进入
          </button>
          ${
            canDissolve
              ? `<button class="btn btn-danger btn-sm delete-room-btn" type="button" data-room-id="${escapeHtml(
                  r.roomId
                )}">解散</button>`
              : ''
          }
        </div>
      </div>
    `;
    })
    .join('');
}

async function deleteRoom(roomId, fromRoomView = false, options = {}) {
  const cleanRoom = String(roomId || '').trim().toUpperCase();
  if (!cleanRoom || appState.isSubmitting) return;
  const { skipConfirm = false, passwordOverride } = options;
  if (
    !skipConfirm &&
    !window.confirm(`确定要解散并彻底删除房间 ${cleanRoom} 吗？解散后所有玩家将退出且对局数据无法恢复。`)
  ) {
    return;
  }
  const deletingCurrent = fromRoomView || appState.roomId === cleanRoom;
  const actorName = deletingCurrent
    ? appState.playerName || getJoinedRooms()[cleanRoom] || ''
    : getJoinedRooms()[cleanRoom] || appState.homeNickname || '';
  if (deletingCurrent) {
    stopPolling();
    appState.latestStateSeq += 1;
  }
  appState.isSubmitting = true;
  try {
    const deleteUrl = `/api/rooms/${encodeURIComponent(cleanRoom)}${
      actorName ? `?player=${encodeURIComponent(actorName)}` : ''
    }`;
    await apiFetch(deleteUrl, {
      method: 'DELETE',
      ...(passwordOverride !== undefined ? { password: passwordOverride } : {}),
    });
    forgetJoinedRoom(cleanRoom);
    forgetRoomPassword(cleanRoom);
    showToast(`房间 ${cleanRoom} 已解散`, 'success');
    if (fromRoomView || appState.roomId === cleanRoom) {
      leaveToHome();
    } else {
      await loadRoomsList();
    }
  } catch (err) {
    if (err.code === 'ROOM_PASSWORD_REQUIRED' || err.code === 'INVALID_PASSWORD') {
      forgetRoomPassword(cleanRoom);
      appState.isSubmitting = false;
      const enteredPw = await openPasswordModal({
        roomId: cleanRoom,
        message: '解散该密码房间前需要验证密码。',
        errorMessage:
          err.code === 'INVALID_PASSWORD' || passwordOverride ? '房间密码错误，请重新输入' : '',
      });
      if (enteredPw) {
        return deleteRoom(cleanRoom, fromRoomView, {
          skipConfirm: true,
          passwordOverride: enteredPw,
        });
      }
      if (
        deletingCurrent &&
        appState.roomId === cleanRoom &&
        !appState.pollTimer &&
        appState.autoRefresh &&
        !document.hidden &&
        !appState.pollPausedIdle
      ) {
        scheduleNextPoll();
      }
      return;
    }
    if (deletingCurrent && (err.code === 'ROOM_NOT_FOUND' || err.status === 404)) {
      forgetJoinedRoom(cleanRoom);
      forgetRoomPassword(cleanRoom);
      showToast('该房间已不存在或已被解散', 'info');
      leaveToHome();
      return;
    }
    showToast(err.message, 'error');
    if (
      deletingCurrent &&
      appState.roomId === cleanRoom &&
      !appState.pollTimer &&
      appState.autoRefresh &&
      !document.hidden &&
      !appState.pollPausedIdle
    ) {
      scheduleNextPoll();
    }
  } finally {
    appState.isSubmitting = false;
  }
}

async function enterRoom(roomId, rawOptions = {}) {
  const cleanRoom = String(roomId || '').trim().toUpperCase();
  if (!cleanRoom) {
    showToast('请输入房间号', 'error');
    return;
  }
  const opts = typeof rawOptions === 'boolean' ? { autoJoin: rawOptions } : rawOptions || {};
  const {
    autoJoin = false,
    blockOnConflict = false,
    fromInvite = false,
    fromRoomList = false,
    password,
  } = opts;

  const candidatePw =
    typeof password === 'string' ? password.trim() : getRoomPassword(cleanRoom);
  const ownedName = getJoinedRooms()[cleanRoom] || '';
  const rawInputNickname = el.nicknameInput.value.trim();
  const hasExplicitIdentity =
    Boolean(localStorage.getItem(STORAGE_NICKNAME_KEY)) ||
    Boolean(rawInputNickname && rawInputNickname !== '玩家1');
  const nickname = rawInputNickname || appState.homeNickname || '玩家1';
  const initialQueryPlayer =
    ownedName || (!fromInvite && !fromRoomList && hasExplicitIdentity ? nickname : '');
  const enterSeq = ++appState.latestStateSeq;

  try {
    let data = await apiFetch(buildStateUrl(cleanRoom, initialQueryPlayer), {
      password: candidatePw,
    });
    if (enterSeq !== appState.latestStateSeq) return;

    let targetPlayer = '';
    let conflictNotice = '';
    let suggestedName = '';

    if (data.state.phase === 'lobby') {
      const ownedPlayer = ownedName ? findPlayerByKey(data.state.players, ownedName) : null;
      if (ownedPlayer) {
        targetPlayer = ownedPlayer.name;
        rememberJoinedRoom(cleanRoom, ownedPlayer.name);
      } else {
        if (ownedName) forgetJoinedRoom(cleanRoom);

        if (autoJoin && blockOnConflict) {
          try {
            data = await apiFetch(`/api/rooms/${encodeURIComponent(cleanRoom)}/join`, {
              method: 'POST',
              password: candidatePw,
              body: { player: nickname },
            });
          } catch (joinErr) {
            if (enterSeq !== appState.latestStateSeq) return;
            if (
              joinErr.code === 'ROOM_PASSWORD_REQUIRED' ||
              joinErr.code === 'INVALID_PASSWORD'
            ) {
              throw joinErr;
            }
            showToast(joinErr.message, 'error');
            if (joinErr.code === 'DUPLICATE_PLAYER_NAME' && el.nicknameInput) {
              el.nicknameInput.focus();
              el.nicknameInput.select();
            }
            return;
          }
          if (enterSeq !== appState.latestStateSeq) return;
          const canonicalName = findPlayerByKey(data.state.players, nickname)?.name || nickname;
          setHomeNickname(canonicalName);
          rememberJoinedRoom(cleanRoom, canonicalName);
          targetPlayer = canonicalName;
        } else if (autoJoin) {
          const conflicting = findPlayerByKey(data.state.players, nickname);
          if (conflicting) {
            conflictNotice = `昵称「${nickname}」已被房间内玩家「${conflicting.name}」使用，请更换一个不同的昵称入座`;
            suggestedName = suggestUniqueNickname(data.state.players);
            showToast(conflictNotice, 'info');
          } else if (data.state.playerCount >= 10) {
            conflictNotice = '房间人数已满（10人），当前为旁观视角';
            showToast(conflictNotice, 'info');
          } else {
            try {
              data = await apiFetch(`/api/rooms/${encodeURIComponent(cleanRoom)}/join`, {
                method: 'POST',
                password: candidatePw,
                body: { player: nickname },
              });
              if (enterSeq !== appState.latestStateSeq) return;
              const canonicalName = findPlayerByKey(data.state.players, nickname)?.name || nickname;
              setHomeNickname(canonicalName);
              rememberJoinedRoom(cleanRoom, canonicalName);
              targetPlayer = canonicalName;
            } catch (joinErr) {
              if (enterSeq !== appState.latestStateSeq) return;
              if (
                joinErr.code === 'DUPLICATE_PLAYER_NAME' ||
                joinErr.code === 'ROOM_FULL' ||
                joinErr.code === 'GAME_ALREADY_STARTED'
              ) {
                data = await apiFetch(buildStateUrl(cleanRoom, ''), { password: candidatePw });
                if (enterSeq !== appState.latestStateSeq) return;
                if (joinErr.code === 'ROOM_FULL') {
                  conflictNotice = '房间人数已满（10人），当前为旁观视角';
                } else if (joinErr.code === 'GAME_ALREADY_STARTED') {
                  conflictNotice = '游戏已开始，当前为旁观视角';
                } else {
                  conflictNotice = `昵称「${nickname}」已被占用，请更换一个不同的昵称入座`;
                  suggestedName = suggestUniqueNickname(data.state.players);
                }
                showToast(conflictNotice, 'info');
              } else {
                throw joinErr;
              }
            }
          }
        } else {
          const conflicting = findPlayerByKey(data.state.players, nickname);
          if (conflicting) {
            conflictNotice = `昵称「${nickname}」已被房间内玩家「${conflicting.name}」使用，请更换一个不同的昵称入座`;
            suggestedName = suggestUniqueNickname(data.state.players);
          } else {
            suggestedName = localStorage.getItem(STORAGE_NICKNAME_KEY)
              ? nickname
              : suggestUniqueNickname(data.state.players);
          }
        }
      }
    } else {
      const ownedPlayer = ownedName ? findPlayerByKey(data.state.players, ownedName) : null;
      if (ownedName && !ownedPlayer) {
        forgetJoinedRoom(cleanRoom);
      }
      const matchedByNickname =
        !fromInvite && !fromRoomList && hasExplicitIdentity
          ? findPlayerByKey(data.state.players, nickname)
          : null;
      const resolvedPlayer = ownedPlayer || matchedByNickname;
      if (resolvedPlayer) {
        targetPlayer = resolvedPlayer.name;
        if (ownedPlayer) rememberJoinedRoom(cleanRoom, resolvedPlayer.name);
        if (resolvedPlayer.name !== initialQueryPlayer) {
          data = await apiFetch(buildStateUrl(cleanRoom, resolvedPlayer.name), {
            password: candidatePw,
          });
          if (enterSeq !== appState.latestStateSeq) return;
        }
      } else {
        targetPlayer = '';
      }
    }

    if (enterSeq !== appState.latestStateSeq) return;

    if (data.state.hasPassword && candidatePw) {
      rememberRoomPassword(cleanRoom, candidatePw);
    }
    if (el.joinPasswordInput && !fromInvite) {
      el.joinPasswordInput.value = '';
    }

    appState.roomId = cleanRoom;
    appState.playerName = targetPlayer;
    appState.nameConflictNotice = conflictNotice;
    appState.suggestedSeatName = suggestedName;
    appState.roomState = data.state;
    appState.showIdentity = Boolean(data.state.phase !== 'lobby' && data.state.privateView);
    appState.judgeConfirmed = false;
    appState.selectedTeam = [];
    appState.selectedTarget = '';
    syncUrlRoom(cleanRoom);
    el.appShell.classList.add('in-room');
    if (el.roomMoreMenu) el.roomMoreMenu.open = false;
    el.homeView.classList.add('hidden');
    el.roomView.classList.remove('hidden');
    renderRoom();
    startPolling();
  } catch (err) {
    if (enterSeq !== appState.latestStateSeq) return;
    if (err.code === 'ROOM_PASSWORD_REQUIRED' || err.code === 'INVALID_PASSWORD') {
      forgetRoomPassword(cleanRoom);
      const enteredPw = await openPasswordModal({
        roomId: cleanRoom,
        message: `加入或查看房间 ${cleanRoom} 需要验证密码。`,
        errorMessage:
          err.code === 'INVALID_PASSWORD' || candidatePw ? '房间密码错误，请重新输入' : '',
      });
      if (enterSeq !== appState.latestStateSeq) return;
      if (enteredPw) {
        return enterRoom(cleanRoom, { ...opts, password: enteredPw });
      }
      if (appState.roomId === cleanRoom) {
        leaveToHome();
      } else if (!appState.roomId) {
        syncUrlRoom(null);
        loadRoomsList();
      }
      return;
    }
    showToast(err.message, 'error');
    if (appState.roomId === cleanRoom) {
      leaveToHome();
    } else if (!appState.roomId) {
      syncUrlRoom(null);
      loadRoomsList();
    }
  }
}

function leaveToHome() {
  stopPolling();
  appState.latestStateSeq += 1;
  appState.activeFetchSeq = appState.latestStateSeq;
  appState.isFetching = false;
  if (el.manualRefreshBtn) el.manualRefreshBtn.disabled = false;
  if (el.resumePollBtn) el.resumePollBtn.disabled = false;
  appState.roomId = null;
  appState.roomState = null;
  appState.showIdentity = false;
  appState.judgeConfirmed = false;
  appState.unchangedPolls = 0;
  appState.pollPausedIdle = false;
  appState.currentPollIntervalMs = 3000;
  updatePollingUi();
  appState.nameConflictNotice = '';
  appState.suggestedSeatName = '';
  appState.playerName = appState.homeNickname;
  el.nicknameInput.value = appState.homeNickname;
  el.judgeModal.classList.add('hidden');
  closePasswordModal(null);
  if (el.roomMoreMenu) el.roomMoreMenu.open = false;
  syncUrlRoom(null);
  el.appShell.classList.remove('in-room');
  el.roomView.classList.add('hidden');
  el.homeView.classList.remove('hidden');
  loadRoomsList();
}

async function refreshRoomState({ silent = false, manual = false } = {}) {
  const targetRoom = appState.roomId;
  const targetPlayer = appState.playerName;
  if (!targetRoom) return;
  if (silent && appState.isFetching) return;
  if (manual && el.manualRefreshBtn?.disabled) return;
  const reqSeq = ++appState.latestStateSeq;
  appState.activeFetchSeq = reqSeq;
  appState.isFetching = true;
  if (manual) {
    if (el.manualRefreshBtn) el.manualRefreshBtn.disabled = true;
    if (el.resumePollBtn) el.resumePollBtn.disabled = true;
  }
  try {
    const data = await apiFetch(buildStateUrl(targetRoom, targetPlayer));
    if (
      reqSeq !== appState.latestStateSeq ||
      appState.roomId !== targetRoom ||
      appState.playerName !== targetPlayer
    ) {
      return;
    }
    const prevState = appState.roomState;
    const prevVersion = prevState?.version;
    const prevPhase = prevState?.phase;
    const changed = prevVersion !== data.state.version;
    appState.roomState = data.state;

    const hadOwnedSeat = getJoinedRooms()[targetRoom];
    const wasSeatedPreviously = Boolean(
      prevState && prevState.players?.some((p) => p.name === targetPlayer)
    );
    const stillSeatedNow = Boolean(data.state.players?.some((p) => p.name === targetPlayer));
    if (
      wasSeatedPreviously &&
      !stillSeatedNow &&
      data.state.phase === 'lobby' &&
      hadOwnedSeat === targetPlayer
    ) {
      forgetJoinedRoom(targetRoom);
      appState.playerName = '';
      appState.suggestedSeatName = suggestUniqueNickname(data.state.players);
      showToast('你已被房主移出房间', 'error');
    }

    if (prevPhase !== data.state.phase) {
      appState.selectedTeam = [];
      appState.selectedTarget = '';
      if (data.state.phase === 'lobby') {
        appState.showIdentity = false;
        appState.judgeConfirmed = false;
        el.judgeModal.classList.add('hidden');
      } else if (prevPhase === 'lobby' || prevPhase === 'finished') {
        appState.showIdentity = Boolean(data.state.privateView);
        appState.judgeConfirmed = false;
        el.judgeModal.classList.add('hidden');
      }
    }
    if (changed || manual) {
      appState.unchangedPolls = 0;
      appState.lastActivityAt = Date.now();
      appState.pollPausedIdle = false;
    } else if (silent) {
      appState.unchangedPolls += 1;
    }
    if (changed || !silent) {
      renderRoom();
    }
    if (manual) {
      showToast(
        changed
          ? `已更新至最新状态 (v${data.state.version})`
          : `已是最新状态 (v${data.state.version})`,
        changed ? 'success' : 'info'
      );
    }
  } catch (err) {
    if (
      reqSeq !== appState.latestStateSeq ||
      appState.roomId !== targetRoom ||
      appState.playerName !== targetPlayer
    ) {
      return;
    }
    if (err.code === 'ROOM_PASSWORD_REQUIRED' || err.code === 'INVALID_PASSWORD') {
      forgetRoomPassword(targetRoom);
      stopPolling();
      appState.isFetching = false;
      const enteredPw = await openPasswordModal({
        roomId: targetRoom,
        message: '继续查看房间状态需要验证房间密码。',
        errorMessage: err.code === 'INVALID_PASSWORD' ? '房间密码错误，请重新输入' : '',
      });
      if (reqSeq !== appState.latestStateSeq || appState.roomId !== targetRoom) return;
      if (enteredPw) {
        rememberRoomPassword(targetRoom, enteredPw);
        await refreshRoomState({ silent: false, manual: false });
      } else {
        leaveToHome();
      }
      return;
    }
    if (err.code === 'ROOM_NOT_FOUND' || err.status === 404) {
      forgetJoinedRoom(targetRoom);
      forgetRoomPassword(targetRoom);
      showToast('该房间已不存在或已被解散', 'error');
      leaveToHome();
      return;
    }
    if (silent) {
      appState.unchangedPolls += 1;
    } else {
      showToast(err.message, 'error');
    }
  } finally {
    if (reqSeq === appState.activeFetchSeq) {
      appState.isFetching = false;
      if (el.manualRefreshBtn) el.manualRefreshBtn.disabled = false;
      if (el.resumePollBtn) el.resumePollBtn.disabled = false;
    } else if (manual) {
      if (el.manualRefreshBtn) el.manualRefreshBtn.disabled = false;
      if (el.resumePollBtn) el.resumePollBtn.disabled = false;
    }
    if (
      appState.roomId === targetRoom &&
      !appState.isFetching &&
      !appState.pollTimer &&
      appState.autoRefresh &&
      !document.hidden &&
      !activePasswordResolver
    ) {
      scheduleNextPoll();
    } else if (appState.roomId === targetRoom) {
      updatePollingUi();
    }
  }
}

async function runRoomAction(endpoint, body, successMessage) {
  const targetRoom = appState.roomId;
  if (!targetRoom || appState.isSubmitting) return false;
  appState.isSubmitting = true;
  const reqSeq = ++appState.latestStateSeq;
  try {
    const data = await apiFetch(`/api/rooms/${encodeURIComponent(targetRoom)}/${endpoint}`, {
      method: 'POST',
      body: { player: appState.playerName, ...body },
    });
    if (appState.roomId !== targetRoom || reqSeq !== appState.latestStateSeq) {
      return false;
    }
    const prevPhase = appState.roomState?.phase;
    appState.roomState = data.state;
    appState.selectedTeam = [];
    appState.selectedTarget = '';
    if (prevPhase && prevPhase !== data.state.phase) {
      if (data.state.phase === 'lobby') {
        appState.showIdentity = false;
        appState.judgeConfirmed = false;
        el.judgeModal.classList.add('hidden');
      } else if (prevPhase === 'lobby' || prevPhase === 'finished') {
        appState.showIdentity = Boolean(data.state.privateView);
        appState.judgeConfirmed = false;
        el.judgeModal.classList.add('hidden');
      }
    }
    renderRoom();
    resetPollingCadence();
    if (successMessage) showToast(successMessage, 'success');
    return true;
  } catch (err) {
    if (appState.roomId !== targetRoom) return false;
    if (err.code === 'ROOM_PASSWORD_REQUIRED' || err.code === 'INVALID_PASSWORD') {
      forgetRoomPassword(targetRoom);
      showToast(err.message, 'error');
      return false;
    }
    if (err.code === 'ROOM_NOT_FOUND' || err.status === 404) {
      forgetJoinedRoom(targetRoom);
      forgetRoomPassword(targetRoom);
      showToast('该房间已不存在或已被解散', 'error');
      leaveToHome();
      return false;
    }
    showToast(err.message, 'error');
    if (
      !appState.pollTimer &&
      !appState.isFetching &&
      appState.autoRefresh &&
      !document.hidden &&
      !appState.pollPausedIdle
    ) {
      scheduleNextPoll();
    }
    return false;
  } finally {
    appState.isSubmitting = false;
  }
}

function formatPlannedRolesText(plannedRoles) {
  if (!plannedRoles || !plannedRoles.length) return '';
  return plannedRoles.map((r) => `${r.name}${r.count > 1 ? `×${r.count}` : ''}`).join('、');
}

function renderPlannedRolesBadges(plannedRoles) {
  if (!plannedRoles || !plannedRoles.length) return '';
  return plannedRoles
    .map(
      (r) =>
        `<span class="pill ${r.alignment === 'good' ? 'pill-good' : 'pill-evil'}">${escapeHtml(r.name)}${
          r.count > 1 ? ` ×${r.count}` : ''
        }</span>`
    )
    .join('');
}

function renderRoom() {
  const s = appState.roomState;
  if (!s) return;

  el.roomCodeText.textContent = s.roomId;
  el.phaseBadge.textContent = s.phaseLabel;
  el.playerCountBadge.textContent = `${s.playerCount}人`;
  if (el.roomLockBadge) {
    el.roomLockBadge.classList.toggle('hidden', !s.hasPassword);
  }
  el.versionBadge.textContent = `v${s.version}`;
  el.scoreSummaryText.innerHTML = `<span style="color:var(--good)">好人 ${s.goodWins}</span> : <span style="color:var(--evil)">${s.evilWins} 坏人</span>`;
  if (s.phase !== 'lobby' && s.plannedRoles && s.plannedRoles.length) {
    el.inGameRolesText.textContent = `本局板子：${formatPlannedRolesText(s.plannedRoles)}${
      s.config.ladyOfLake ? ' · 含湖中女神' : ''
    }`;
    el.inGameRolesText.classList.remove('hidden');
  } else {
    el.inGameRolesText.textContent = '';
    el.inGameRolesText.classList.add('hidden');
  }

  // Current player badge + overflow perspective switcher
  const mePlayer = s.players.find((p) => p.name === appState.playerName);
  if (el.currentPlayerBadge) {
    el.currentPlayerBadge.textContent = mePlayer ? mePlayer.name : '旁观';
    el.currentPlayerBadge.classList.toggle('is-spectator', !mePlayer);
  }
  const canDissolve = !s.host || appState.playerName === s.host;
  if (el.deleteCurrentRoomBtn) {
    el.deleteCurrentRoomBtn.classList.toggle('hidden', !canDissolve);
  }
  if (el.deleteMenuDivider) {
    el.deleteMenuDivider.classList.toggle('hidden', !canDissolve);
  }

  const seatedNames = new Set(s.players.map((p) => p.name));
  const options = s.players.map((p) => ({ value: p.name, label: p.name }));
  if (!appState.playerName) {
    options.unshift({ value: '', label: '未入座（旁观）' });
  } else if (!seatedNames.has(appState.playerName)) {
    options.unshift({ value: appState.playerName, label: `${appState.playerName}（未入座）` });
  }
  el.perspectiveSelect.innerHTML = options
    .map(
      (opt) =>
        `<option value="${escapeHtml(opt.value)}" ${
          opt.value === appState.playerName ? 'selected' : ''
        }>${escapeHtml(opt.label)}</option>`
    )
    .join('');

  // Reject track
  el.rejectTrackText.textContent = `${s.rejectTrack}/5`;
  el.rejectTrackDots.innerHTML = Array.from({ length: 5 }, (_, i) =>
    `<span class="reject-dot ${i < s.rejectTrack ? 'filled' : ''}"></span>`
  ).join('');

  // Quest track (always 5 columns)
  if (!s.questPlan.length) {
    el.questTrack.innerHTML =
      '<div class="empty-state" style="grid-column: 1 / -1">集齐 5–10 人后显示 5 轮任务规模</div>';
  } else {
    el.questTrack.innerHTML = s.questPlan
      .map((q) => {
        let cls = 'quest-node';
        let statusLabel = '待战';
        if (q.status === 'current') {
          cls += ' current';
          statusLabel = '进行中';
        } else if (q.result) {
          cls += q.result.passed ? ' passed' : ' failed';
          statusLabel = q.result.passed
            ? `✓ ${q.result.successCount}:${q.result.failCount}`
            : `✗ ${q.result.successCount}:${q.result.failCount}`;
        }
        return `
          <div class="${cls}">
            <div class="quest-head-row">
              <span>R${q.questNumber}</span>
              ${q.requiredFails > 1 ? '<span class="quest-two-badge">2败</span>' : ''}
            </div>
            <div class="quest-size">${q.teamSize}人</div>
            <div class="quest-sub">${escapeHtml(statusLabel)}</div>
          </div>
        `;
      })
      .join('');
  }

  renderIdentityCard(s);
  renderActionPanel(s);
  renderPlayersList(s);
  renderHistoryPanel(s);
}

function renderIdentityCard(s) {
  if (s.phase === 'lobby') {
    el.identitySummary.textContent = '我的秘密身份 · 发牌后可查看';
    el.identityHeadBar?.classList.add('is-disabled');
    el.toggleIdentityBtn.disabled = true;
    el.toggleIdentityBtn.textContent = '待开局';
    el.identityBody.classList.add('hidden');
    el.identityBody.innerHTML = '';
    return;
  }

  const pv = s.privateView;
  if (!pv) {
    el.identitySummary.textContent = appState.playerName
      ? `旁观视角（${appState.playerName} 未入座）`
      : '旁观视角（未入座）';
    el.identityHeadBar?.classList.add('is-disabled');
    el.toggleIdentityBtn.disabled = true;
    el.toggleIdentityBtn.textContent = '旁观';
    el.identityBody.classList.add('hidden');
    el.identityBody.innerHTML = '';
    return;
  }

  el.identityHeadBar?.classList.remove('is-disabled');
  el.toggleIdentityBtn.disabled = false;
  el.toggleIdentityBtn.textContent = appState.showIdentity ? '隐藏身份' : '查看身份';

  if (!appState.showIdentity) {
    el.identitySummary.innerHTML = `我的身份（<strong>${escapeHtml(pv.player)}</strong>）· 防窥已隐藏`;
    el.identityBody.classList.add('hidden');
    el.identityBody.innerHTML = '';
    return;
  }

  el.identitySummary.innerHTML = `<strong>${escapeHtml(pv.player)}</strong> · ${escapeHtml(pv.roleName)}`;
  el.identityBody.classList.remove('hidden');

  const visionHtml = pv.vision.length
    ? `<ul class="vision-list">${pv.vision
        .map(
          (v) =>
            `<li class="vision-chip">#${v.seat + 1} ${escapeHtml(v.name)} · <span class="muted-text">${escapeHtml(
              v.label
            )}</span></li>`
        )
        .join('')}</ul>`
    : '<p class="muted-text" style="margin-top:6px">夜间视野：无可见目标</p>';

  const ladyHtml = pv.ladyResults.length
    ? `<div style="margin-top:8px"><strong style="font-size:0.8rem">女神查验：</strong>${pv.ladyResults
        .map(
          (item) =>
            `<span class="pill ${item.alignment === 'good' ? 'pill-good' : 'pill-evil'}" style="margin-left:4px">R${
              item.afterQuest
            } ${escapeHtml(item.target)}=${item.alignment === 'good' ? '好人' : '坏人'}</span>`
        )
        .join('')}</div>`
    : '';

  const portraitUrl = getRoleImage(pv.role);
  el.identityBody.innerHTML = `
    <div class="identity-reveal ${pv.alignment}">
      <div class="identity-layout">
        ${
          portraitUrl
            ? `<img class="identity-portrait" src="${portraitUrl}" alt="${escapeHtml(
                pv.roleName
              )}" width="80" height="80" />`
            : ''
        }
        <div class="identity-main">
          <div class="identity-top">
            <span class="role-title">${escapeHtml(pv.roleName)}</span>
            <span class="pill ${pv.alignment === 'good' ? 'pill-good' : 'pill-evil'}">${escapeHtml(
              pv.alignmentName
            )}</span>
          </div>
          <p class="muted-text">${escapeHtml(pv.description)}</p>
          <div style="margin-top:6px">
            <strong style="font-size:0.8rem">夜间信息：</strong>
            ${visionHtml}
          </div>
          ${ladyHtml}
        </div>
      </div>
    </div>
  `;
}

function renderActionPanel(s) {
  const me = s.players.find((p) => p.name === appState.playerName);
  const currentQuestInfo = s.questPlan?.find((q) => q.questNumber === s.questNumber) || null;
  const protectNote =
    currentQuestInfo && currentQuestInfo.requiredFails > 1
      ? `<p class="protect-note">保护轮规则：第 ${s.questNumber} 轮需要 ${currentQuestInfo.requiredFails} 张「任务失败」才判定任务失败</p>`
      : '';
  const dangerRejectHtml =
    s.rejectTrack === 4
      ? '<p class="danger-note">高危警告：本轮已连续流局 4/5 次，若本次组队再被否决，坏人阵营将直接获胜！</p>'
      : '';

  if (s.phase === 'lobby') {
    const isHost = Boolean(s.host && appState.playerName === s.host);
    el.actionTitle.textContent = '等待阶段 · 人员与板子配置';
    const isAuto = s.config.mode === 'auto';
    const suggestedValue = appState.suggestedSeatName || suggestUniqueNickname(s.players);
    const conflictHtml =
      !me && appState.nameConflictNotice
        ? `<p class="conflict-note">${escapeHtml(appState.nameConflictNotice)}</p>`
        : '';
    const joinBtnHtml = me
      ? `<button id="leaveRoomBtn" class="btn btn-ghost" type="button">离开座位</button>`
      : `<div class="inline-row compact-inline" style="flex:1;min-width:220px">
          <input id="seatNicknameInput" type="text" maxlength="24" value="${escapeHtml(
            suggestedValue
          )}" placeholder="输入唯一昵称（同房不可重名）" autocomplete="off" />
          <button id="seatJoinBtn" class="btn btn-primary" type="button">加入座位</button>
        </div>`;

    const botBtnHtml =
      isHost && s.playerCount < 5
        ? `<button id="fillBotsBtn" class="btn btn-secondary" type="button">补齐测试玩家至 5 人</button>`
        : '';
    const startBtnHtml = isHost
      ? `<button id="startGameBtn" class="btn btn-primary" type="button" ${
          s.configValidation.valid ? '' : 'disabled'
        }>发牌并开始游戏</button>`
      : `<p class="muted-text" style="margin:4px 0 0">当前房主为「${escapeHtml(
          s.host || '暂无'
        )}」，仅房主可点击开始或解散房间。</p>`;

    el.actionBody.innerHTML = `
      ${conflictHtml}
      <div class="config-box">
        <div class="radio-row">
          <label class="check-row">
            <input type="radio" name="configMode" value="auto" ${isAuto ? 'checked' : ''} />
            <span>默认经典配置（按人数自动匹配标准板子）</span>
          </label>
          <label class="check-row">
            <input type="radio" name="configMode" value="custom" ${!isAuto ? 'checked' : ''} />
            <span>自定义特殊角色（必含梅林与刺客）</span>
          </label>
        </div>
        <div class="config-grid">
          <label class="check-row">
            <input type="checkbox" class="cfg-check" data-key="percival" ${s.config.percival ? 'checked' : ''} ${
              isAuto ? 'disabled' : ''
            } />
            <span>派西维尔（好人）</span>
          </label>
          <label class="check-row">
            <input type="checkbox" class="cfg-check" data-key="morgana" ${s.config.morgana ? 'checked' : ''} ${
              isAuto ? 'disabled' : ''
            } />
            <span>莫甘娜（坏人）</span>
          </label>
          <label class="check-row">
            <input type="checkbox" class="cfg-check" data-key="mordred" ${s.config.mordred ? 'checked' : ''} ${
              isAuto ? 'disabled' : ''
            } />
            <span>莫德雷德（坏人）</span>
          </label>
          <label class="check-row">
            <input type="checkbox" class="cfg-check" data-key="oberon" ${s.config.oberon ? 'checked' : ''} ${
              isAuto ? 'disabled' : ''
            } />
            <span>奥伯伦（坏人）</span>
          </label>
          <label class="check-row">
            <input type="checkbox" class="cfg-check" data-key="ladyOfLake" ${s.config.ladyOfLake ? 'checked' : ''} />
            <span>启用「湖中女神」（2/3/4轮后查验）</span>
          </label>
        </div>
        ${
          s.configValidation.valid
            ? '<p class="muted-text" style="margin-top:8px;color:#34d399">当前人数与板子配置合法，可随时开始游戏</p>'
            : `<p class="muted-text" style="margin-top:8px;color:#fca5a5">${escapeHtml(
                s.configValidation.error
              )}</p>`
        }
        ${
          s.plannedRoles && s.plannedRoles.length
            ? `<div class="planned-roles-bar"><span class="muted-text">本局将发角色：</span>${renderPlannedRolesBadges(
                s.plannedRoles
              )}</div>`
            : ''
        }
      </div>
      <div class="action-buttons">
        ${joinBtnHtml}
        ${botBtnHtml}
        ${startBtnHtml}
      </div>
    `;
    return;
  }

  if (s.phase === 'team_select') {
    el.actionTitle.textContent = `第 ${s.questNumber} 轮 · 队长选人出队`;
    const isLeader = s.currentLeader === appState.playerName;
    const reqSize = s.requiredTeamSize;

    if (!isLeader) {
      el.actionBody.innerHTML = `
        ${dangerRejectHtml}
        ${protectNote}
        <p class="action-prompt">当前队长为 <strong style="color:var(--gold)">${escapeHtml(
          s.currentLeader
        )}</strong>，需要选择 <strong>${reqSize}</strong> 名玩家执行第 ${s.questNumber} 轮任务。</p>
        <p class="muted-text">等待队长提交出队名单...</p>
      `;
      return;
    }

    const validSet = new Set(s.players.map((p) => p.name));
    appState.selectedTeam = appState.selectedTeam.filter((n) => validSet.has(n));

    el.actionBody.innerHTML = `
      ${dangerRejectHtml}
      ${protectNote}
      <p class="action-prompt">你是本轮队长！请选择 <strong>${reqSize}</strong> 名出队玩家（已选 ${
        appState.selectedTeam.length
      } / ${reqSize}）：</p>
      <div class="team-picker">
        ${s.players
          .map((p) => {
            const selected = appState.selectedTeam.includes(p.name);
            return `<button type="button" class="pick-btn team-member-btn ${
              selected ? 'selected' : ''
            }" data-player="${escapeHtml(p.name)}">#${p.seat + 1} ${escapeHtml(p.name)}</button>`;
          })
          .join('')}
      </div>
      <div class="action-buttons">
        <button id="submitTeamBtn" class="btn btn-primary btn-full" type="button" ${
          appState.selectedTeam.length === reqSize ? '' : 'disabled'
        }>提交出队名单</button>
      </div>
    `;
    return;
  }

  if (s.phase === 'team_vote') {
    el.actionTitle.textContent = `第 ${s.questNumber} 轮 · 全员组队暗投`;
    const votedCount = s.teamVoteProgress.votedCount;
    const total = s.teamVoteProgress.totalPlayers;
    const myVoted = me ? me.hasVotedTeam : false;
    const myVote = s.privateView?.myTeamVote;
    const waitingNames = s.players.filter((p) => !p.hasVotedTeam).map((p) => p.name);
    const remainCount = Math.max(0, total - votedCount);

    let voteControlsHtml = '';
    if (!me) {
      voteControlsHtml =
        '<span class="muted-text">你当前处于旁观视角，无法投票（同机测试可在右上角「⋯」中切换座位）</span>';
    } else if (myVoted) {
      const voteWord = myVote === true ? '赞成出队' : myVote === false ? '反对出队' : '已提交';
      const pillClass = myVote === false ? 'pill-evil' : 'pill-good';
      voteControlsHtml = `<span class="pill ${pillClass}">你已锁定投票：「${voteWord}」（保密中，待其余 ${remainCount} 人投完后同时亮票）</span>`;
    } else {
      voteControlsHtml = `
        <button id="voteApproveBtn" class="btn btn-good" type="button">✓ 赞成出队</button>
        <button id="voteRejectBtn" class="btn btn-danger" type="button">✗ 反对出队</button>
      `;
    }

    el.actionBody.innerHTML = `
      ${dangerRejectHtml}
      ${protectNote}
      <div class="blind-vote-banner">同步暗投 · 亮票前互相不可见，全员提交后同时公开所有人的票</div>
      <p class="action-prompt">队长 <strong>${escapeHtml(s.currentLeader)}</strong> 提名出队名单：
        <strong style="color:var(--gold)">${s.proposedTeam.map(escapeHtml).join('、')}</strong>
      </p>
      <p class="muted-text">当前投票进度：<strong>${votedCount} / ${total}</strong> 人已提交（仅标记是否已投，不透露票型）</p>
      ${
        waitingNames.length
          ? `<p class="wait-players-line">等待投票：${waitingNames.map(escapeHtml).join('、')}</p>`
          : ''
      }
      <div class="${me && !myVoted ? 'action-buttons-split' : 'action-buttons'}">
        ${voteControlsHtml}
      </div>
    `;
    return;
  }

  if (s.phase === 'quest_vote') {
    el.actionTitle.textContent = `第 ${s.questNumber} 轮 · 秘密执行任务`;
    const subCount = s.questVoteProgress.submittedCount;
    const totalTeam = s.questVoteProgress.totalTeamSize;
    const onTeam = me && me.isOnProposedTeam;
    const mySubmitted = me && me.hasSubmittedQuest;
    const myQuestVote = s.privateView?.myQuestVote;
    const isGood = s.privateView?.alignment === 'good';

    let questControlsHtml = '';
    if (!onTeam) {
      questControlsHtml = '<span class="muted-text">你不在本轮任务小队中，等待出队成员完成任务...</span>';
    } else if (mySubmitted) {
      const cardWord =
        myQuestVote === true ? '任务成功' : myQuestVote === false ? '任务失败' : '已提交';
      const cardClass = myQuestVote === false ? 'pill-evil' : 'pill-good';
      questControlsHtml = `<span class="pill ${cardClass}">你已秘密提交：「${cardWord}」（等待其余队友，全员提交后仅公开总票数）</span>`;
    } else {
      questControlsHtml = `
        <button id="questSuccessBtn" class="btn btn-good" type="button">投：任务成功</button>
        <button id="questFailBtn" class="btn btn-danger" type="button" ${
          isGood ? 'disabled title="规则限制：好人阵营只能投任务成功"' : ''
        }>投：任务失败</button>
      `;
    }

    el.actionBody.innerHTML = `
      ${protectNote}
      <p class="action-prompt">任务小队成员：<strong style="color:var(--gold)">${s.proposedTeam
        .map(escapeHtml)
        .join('、')}</strong></p>
      <p class="muted-text">当前执行进度：<strong>${subCount} / ${totalTeam}</strong> 人已提交任务卡（全员提交后自动洗牌计票，不公开个人出票）</p>
      <div class="${onTeam && !mySubmitted ? 'action-buttons-split' : 'action-buttons'}">
        ${questControlsHtml}
      </div>
      ${
        onTeam && !mySubmitted && isGood
          ? '<p class="muted-text" style="margin-top:8px">提示：系统判定你是好人阵营，仅可投「任务成功」。</p>'
          : ''
      }
    `;
    return;
  }

  if (s.phase === 'lady_inspect') {
    el.actionTitle.textContent = '湖中女神查验阵营';
    const isHolder = s.ladyHolder === appState.playerName;
    const ladyImg = getRoleImage('lady');
    const ladyBannerHtml = `
      <div class="lady-banner">
        ${
          ladyImg
            ? `<img class="lady-portrait" src="${ladyImg}" alt="湖中女神" width="64" height="64" />`
            : ''
        }
        <div>
          <p style="margin:0 0 3px;font-size:0.88rem">
            ${
              isHolder
                ? '你持有<strong>湖中女神</strong>！请选择一名尚未持有过女神的玩家查验真实阵营。'
                : `当前湖中女神持有者为 <strong style="color:var(--gold)">${escapeHtml(
                    s.ladyHolder
                  )}</strong>，正在选择查验目标...`
            }
          </p>
          <p class="muted-text">结果仅查验者可见，随后信物移交被查验者。</p>
        </div>
      </div>
    `;
    if (!isHolder) {
      el.actionBody.innerHTML = ladyBannerHtml;
      return;
    }

    if (!s.ladyEligibleTargets.includes(appState.selectedTarget)) {
      appState.selectedTarget = '';
    }

    const seatByName = new Map(s.players.map((p) => [p.name, p.seat]));
    el.actionBody.innerHTML = `
      ${ladyBannerHtml}
      <div class="team-picker">
        ${s.ladyEligibleTargets
          .map((name) => {
            const selected = appState.selectedTarget === name;
            const seat = seatByName.get(name);
            const prefix = typeof seat === 'number' ? `#${seat + 1} ` : '';
            return `<button type="button" class="pick-btn target-btn ${
              selected ? 'selected' : ''
            }" data-target="${escapeHtml(name)}">${prefix}${escapeHtml(name)}</button>`;
          })
          .join('')}
      </div>
      <div class="action-buttons">
        <button id="submitLadyBtn" class="btn btn-primary btn-full" type="button" ${
          appState.selectedTarget ? '' : 'disabled'
        }>确认查验</button>
      </div>
    `;
    return;
  }

  if (s.phase === 'assassinate') {
    el.actionTitle.textContent = '最终阶段 · 刺客刺杀梅林';
    const isAssassin = s.assassinPlayer === appState.playerName;
    if (!isAssassin) {
      el.actionBody.innerHTML = `
        <p class="action-prompt">好人阵营已完成 3 次任务！现在由刺客 <strong style="color:var(--evil)">${escapeHtml(
          s.assassinPlayer || '未知'
        )}</strong> 选择一名玩家进行刺杀...</p>
      `;
      return;
    }

    const knownEvil = new Set((s.privateView?.vision || []).map((v) => v.name));
    const targets = s.players
      .filter((p) => p.name !== appState.playerName && !knownEvil.has(p.name))
      .map((p) => p);
    if (!targets.some((p) => p.name === appState.selectedTarget)) {
      appState.selectedTarget = '';
    }

    el.actionBody.innerHTML = `
      <p class="action-prompt">你是刺客！好人已达成 3 次任务成功，刺中「梅林」即可逆转获胜。请选择你的刺杀目标<span class="muted-text">（已自动排除自己与已知坏人队友）</span>：</p>
      <div class="team-picker">
        ${targets
          .map((p) => {
            const selected = appState.selectedTarget === p.name;
            return `<button type="button" class="pick-btn target-btn ${
              selected ? 'selected' : ''
            }" data-target="${escapeHtml(p.name)}">#${p.seat + 1} ${escapeHtml(p.name)}</button>`;
          })
          .join('')}
      </div>
      <div class="action-buttons">
        <button id="submitAssassinateBtn" class="btn btn-danger btn-full" type="button" ${
          appState.selectedTarget ? '' : 'disabled'
        }>执行刺杀</button>
      </div>
    `;
    return;
  }

  // finished
  const isHost = Boolean(s.host && appState.playerName === s.host);
  const isSeated = Boolean(me);
  const canDissolve = !s.host || isHost;
  const finishedButtonsHtml = isHost
    ? `
      <div class="finished-actions">
        ${
          s.playerCount >= 5
            ? '<button id="playAgainBtn" class="btn btn-primary btn-full" type="button">再来一局（直接发牌）</button>'
            : `<p class="muted-text" style="margin:0;color:#fbbf24">当前房间仅剩 ${s.playerCount} 人（不足 5 人），请先回到等待房补充玩家后再开局</p>`
        }
        <div class="finished-secondary-row">
          <button id="resetToLobbyBtn" class="btn btn-secondary" type="button">回到等待房</button>
          ${isSeated ? '<button id="exitAfterGameBtn" class="btn btn-ghost" type="button">退出房间</button>' : ''}
          ${canDissolve ? '<button id="dissolveAfterGameBtn" class="btn btn-danger" type="button">解散房间</button>' : ''}
        </div>
      </div>
    `
    : `
      <div class="finished-actions">
        <p class="muted-text" style="margin:0">${
          s.host ? `等待房主「${escapeHtml(s.host)}」开启新一局或回到等待房` : '当前房间暂无房主'
        }</p>
        <div class="finished-secondary-row">
          ${
            isSeated
              ? '<button id="exitAfterGameBtn" class="btn btn-secondary" type="button">退出房间</button>'
              : '<button id="backHomeFromFinishedBtn" class="btn btn-secondary" type="button">返回大厅</button>'
          }
          ${canDissolve ? '<button id="dissolveAfterGameBtn" class="btn btn-danger" type="button">解散房间</button>' : ''}
        </div>
      </div>
    `;
  el.actionTitle.textContent = '终局裁决 · 全场复盘';
  el.actionBody.innerHTML = `
    <div class="winner-banner ${s.winner}">
      <h3>${escapeHtml(s.winnerName)}获胜！</h3>
      <p style="margin:0;font-size:0.88rem">${escapeHtml(s.winReasonText)}</p>
      ${
        s.assassination
          ? `<p class="muted-text" style="margin-top:4px">刺杀详情：刺客「${escapeHtml(
              s.assassination.assassin
            )}」刺杀了「${escapeHtml(s.assassination.target)}」（${
              s.assassination.hitMerlin ? '命中梅林' : '未中梅林'
            }）</p>`
          : ''
      }
    </div>
    <div class="rules-table-wrap">
      <table class="reveal-table">
        <thead>
          <tr>
            <th>座位</th>
            <th>玩家</th>
            <th>阵营</th>
            <th>角色</th>
          </tr>
        </thead>
        <tbody>
          ${s.players
            .map((p) => {
              const avatar = getRoleImage(p.role);
              return `
              <tr>
                <td>#${p.seat + 1}</td>
                <td>${escapeHtml(p.name)}</td>
                <td><span class="pill ${p.alignment === 'good' ? 'pill-good' : 'pill-evil'}">${escapeHtml(
                p.alignmentName
              )}</span></td>
                <td>
                  <span class="role-cell">
                    ${
                      avatar
                        ? `<img class="role-mini-avatar" src="${avatar}" alt="${escapeHtml(
                            p.roleName
                          )}" width="28" height="28" loading="lazy" />`
                        : ''
                    }
                    <strong>${escapeHtml(p.roleName)}</strong>
                  </span>
                </td>
              </tr>
            `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
    ${finishedButtonsHtml}
  `;
}

function renderPlayersList(s) {
  el.ladyStatusText.textContent = s.ladyHolder ? `女神：${s.ladyHolder}` : '';
  const isHostViewer = Boolean(s.host && appState.playerName === s.host);
  const isBlindTeamVoting = s.phase === 'team_vote';
  const lastProposal =
    !isBlindTeamVoting && s.phase !== 'lobby' && s.proposalHistory && s.proposalHistory.length
      ? s.proposalHistory[s.proposalHistory.length - 1]
      : null;

  el.playersList.innerHTML = s.players
    .map((p) => {
      const tags = [];
      if ((s.phase === 'lobby' || s.phase === 'finished') && p.isHost) {
        tags.push('<span class="mini-tag">房主</span>');
      }
      if (s.phase === 'lobby' && isHostViewer && p.name !== s.host) {
        tags.push(
          `<button type="button" class="kick-btn" data-player="${escapeHtml(
            p.name
          )}" title="将该玩家移出房间">踢出</button>`
        );
      }
      if (p.isLeader) tags.push('<span class="mini-tag leader">队长</span>');
      if (p.isOnProposedTeam) tags.push('<span class="mini-tag team">出队</span>');
      if (s.phase === 'quest_vote' && p.isOnProposedTeam && p.hasSubmittedQuest) {
        tags.push('<span class="mini-tag voted">已交卡</span>');
      }
      if (p.hasLadyOfLake) tags.push('<span class="mini-tag lady">女神</span>');
      if (s.phase === 'finished' && p.roleName) {
        tags.push(
          `<span class="pill ${p.alignment === 'good' ? 'pill-good' : 'pill-evil'}">${escapeHtml(
            p.roleName
          )}</span>`
        );
      }

      let voteBadgeHtml = '';
      if (isBlindTeamVoting) {
        voteBadgeHtml = p.hasVotedTeam
          ? '<span class="seat-vote-badge sealed" title="已完成暗投，亮票前不可见">已投</span>'
          : '<span class="seat-vote-badge pending" title="尚未提交投票">待投</span>';
      } else if (lastProposal && Object.prototype.hasOwnProperty.call(lastProposal.votes, p.name)) {
        const voted = Boolean(lastProposal.votes[p.name]);
        voteBadgeHtml = `<span class="seat-vote-badge ${voted ? 'yes' : 'no'}" title="上轮组队公投">${
          voted ? '赞' : '反'
        }</span>`;
      }

      const cls = ['player-tile'];
      if (p.name === appState.playerName) cls.push('is-self');
      if (p.isOnProposedTeam) cls.push('is-team-member');

      return `
        <div class="${cls.join(' ')}">
          <div class="player-tile-head">
            <span class="player-name">#${p.seat + 1} ${escapeHtml(p.name)}</span>
            ${voteBadgeHtml}
          </div>
          <div class="player-badges">${tags.join('')}</div>
        </div>
      `;
    })
    .join('');
}

function renderHistoryPanel(s) {
  if (appState.activeTab === 'events') {
    const events = [...s.events].reverse();
    el.historyPanel.innerHTML = events.length
      ? `<div class="log-list">${events
          .map(
            (ev) => `
          <div class="log-item">
            <div class="log-meta">#${ev.seq} · ${escapeHtml(formatTime(ev.timestamp))}</div>
            <div>${escapeHtml(ev.message)}</div>
          </div>
        `
          )
          .join('')}</div>`
      : '<div class="empty-state">暂无事件</div>';
    return;
  }

  if (appState.activeTab === 'proposals') {
    const proposals = s.proposalHistory || [];
    if (!proposals.length) {
      el.historyPanel.innerHTML = '<div class="empty-state">尚无已结算的组队投票</div>';
      return;
    }

    const headCols = proposals
      .map(
        (item) => `
        <th>
          <span class="matrix-round">R${item.questNumber}.${item.proposalNumber}</span>
          <span class="matrix-res ${item.approved ? 'ok' : 'rej'}">${item.approved ? '✓' : '✗'}${
          item.approveCount
        }:${item.rejectCount}</span>
        </th>
      `
      )
      .join('');

    const bodyRows = s.players
      .map((p) => {
        const cells = proposals
          .map((item) => {
            const isLeader = item.leader === p.name;
            const isTeam = item.team.includes(p.name);
            const hasVote = Object.prototype.hasOwnProperty.call(item.votes, p.name);
            const voted = hasVote ? Boolean(item.votes[p.name]) : null;
            const voteHtml =
              voted === null
                ? '<span class="muted-text">-</span>'
                : `<span class="matrix-vote ${voted ? 'yes' : 'no'}">${voted ? '赞' : '反'}</span>`;
            return `
              <td class="matrix-cell ${isTeam ? 'is-team' : ''}" title="${escapeHtml(
                `R${item.questNumber}.${item.proposalNumber} 队长:${item.leader}${isTeam ? ' (出队)' : ''}`
              )}">
                ${isLeader ? '<span class="matrix-leader-dot" title="队长">队</span>' : ''}${voteHtml}
              </td>
            `;
          })
          .join('');
        return `
          <tr>
            <th scope="row" class="matrix-player ${p.name === appState.playerName ? 'is-self' : ''}"><span class="matrix-player-name">#${
              p.seat + 1
            } ${escapeHtml(p.name)}</span></th>
            ${cells}
          </tr>
        `;
      })
      .join('');

    el.historyPanel.innerHTML = `
      <div class="matrix-legend">
        <span class="legend-item"><span class="matrix-vote yes">赞</span>/<span class="matrix-vote no">反</span> 公投</span>
        <span class="legend-item"><span class="legend-team-box"></span> 蓝框=入选出队</span>
        <span class="legend-item"><span class="matrix-leader-dot">队</span> 队长</span>
      </div>
      <div class="matrix-wrap">
        <table class="vote-matrix">
          <thead>
            <tr>
              <th class="matrix-sticky-col">玩家</th>
              ${headCols}
            </tr>
          </thead>
          <tbody>
            ${bodyRows}
          </tbody>
        </table>
      </div>
    `;
    return;
  }

  const quests = [...s.questHistory].reverse();
  el.historyPanel.innerHTML = quests.length
    ? `<div class="log-list">${quests
        .map(
          (q) => `
        <div class="log-item">
          <div class="log-meta">第 ${q.questNumber} 轮 · 队长 ${escapeHtml(q.leader)}</div>
          <div>
            出队：[${q.team.map(escapeHtml).join('、')}] →
            <strong style="color:${q.passed ? '#38bdf8' : '#f87171'}">${
            q.passed ? '任务成功' : '任务失败'
          }</strong>
            （${q.successCount} 成功 / ${q.failCount} 失败，需 ${q.requiredFails} 败）
          </div>
        </div>
      `
        )
        .join('')}</div>`
    : '<div class="empty-state">尚无已结算的任务</div>';
}

async function loadJudgeView() {
  const targetRoom = appState.roomId;
  if (!targetRoom) return;
  try {
    const data = await apiFetch(`/api/rooms/${encodeURIComponent(targetRoom)}/judge`);
    if (appState.roomId !== targetRoom) return;
    const j = data.state;
    const rolesHtml = `
      <h4>全场角色底牌</h4>
      <div class="rules-table-wrap">
        <table class="reveal-table">
          <thead><tr><th>座位</th><th>玩家</th><th>阵营</th><th>角色</th></tr></thead>
          <tbody>
            ${j.allRoles
              .map((r) => {
                const avatar = getRoleImage(r.role);
                return `
                <tr>
                  <td>#${r.seat + 1}</td>
                  <td>${escapeHtml(r.name)}</td>
                  <td>${
                    r.alignment
                      ? `<span class="pill ${r.alignment === 'good' ? 'pill-good' : 'pill-evil'}">${escapeHtml(
                          r.alignmentName
                        )}</span>`
                      : '-'
                  }</td>
                  <td>
                    <span class="role-cell">
                      ${
                        avatar
                          ? `<img class="role-mini-avatar" src="${avatar}" alt="${escapeHtml(
                              r.roleName
                            )}" width="32" height="32" loading="lazy" />`
                          : ''
                      }
                      <span>${escapeHtml(r.roleName || '未发牌')}</span>
                    </span>
                  </td>
                </tr>
              `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    const questsDetailHtml = Object.keys(j.questVotesByPlayer).length
      ? `<h4 style="margin-top:16px">历史任务出票真相</h4>` +
        Object.entries(j.questVotesByPlayer)
          .map(
            ([qNum, votes]) => `
            <div class="log-item" style="margin-bottom:8px">
              <strong>第 ${escapeHtml(qNum)} 轮：</strong>
              ${Object.entries(votes)
                .map(
                  ([p, ok]) =>
                    `<span class="pill ${ok ? 'pill-good' : 'pill-evil'}" style="margin-left:6px">${escapeHtml(p)}: ${
                      ok ? '成功' : '失败'
                    }</span>`
                )
                .join('')}
            </div>
          `
          )
          .join('')
      : '<p class="muted-text" style="margin-top:12px">暂无已结束的任务出票记录</p>';

    const ladyDetailHtml = j.ladyInspectionsFull?.length
      ? `<h4 style="margin-top:16px">湖中女神查验详情</h4>` +
        j.ladyInspectionsFull
          .map(
            (l) => `<div class="log-item">第 ${l.afterQuest} 轮后：${escapeHtml(l.inspector)} 查验 ${escapeHtml(
              l.target
            )} → ${l.alignment === 'good' ? '好人' : '坏人'}</div>`
          )
          .join('')
      : '';

    el.judgeModalContent.innerHTML = rolesHtml + questsDetailHtml + ladyDetailHtml;
    el.judgeModalWarning.classList.add('hidden');
    el.judgeModalContent.classList.remove('hidden');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Event Listeners
el.createRoomBtn.addEventListener('click', async () => {
  if (appState.isSubmitting) return;
  const nickname = el.nicknameInput.value.trim() || '玩家1';
  const customId = el.customRoomIdInput.value.trim().toUpperCase();
  const password = el.createPasswordInput ? el.createPasswordInput.value.trim() : '';
  appState.isSubmitting = true;
  try {
    const data = await apiFetch('/api/rooms', {
      method: 'POST',
      body: {
        host: nickname,
        ...(customId ? { roomId: customId } : {}),
        ...(password ? { password } : {}),
      },
    });
    const canonicalHost = data.state?.host || nickname;
    setHomeNickname(canonicalHost);
    el.customRoomIdInput.value = '';
    if (el.createPasswordInput) el.createPasswordInput.value = '';
    rememberJoinedRoom(data.roomId, canonicalHost);
    if (password) rememberRoomPassword(data.roomId, password);
    await enterRoom(data.roomId, { autoJoin: false, password });
    showToast(`房间 ${data.roomId} 创建成功${password ? '（已设密码）' : ''}`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    appState.isSubmitting = false;
  }
});

el.customRoomIdInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') el.createRoomBtn.click();
});

if (el.createPasswordInput) {
  el.createPasswordInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') el.createRoomBtn.click();
  });
}

el.joinRoomBtn.addEventListener('click', () => {
  const password = el.joinPasswordInput ? el.joinPasswordInput.value.trim() : '';
  enterRoom(el.joinRoomIdInput.value, {
    autoJoin: true,
    blockOnConflict: true,
    ...(password ? { password } : {}),
  });
});

el.joinRoomIdInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') el.joinRoomBtn.click();
});

if (el.joinPasswordInput) {
  el.joinPasswordInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') el.joinRoomBtn.click();
  });
}

el.refreshRoomsBtn.addEventListener('click', () => loadRoomsList());

el.roomsList.addEventListener('click', (e) => {
  const enterBtn = e.target.closest('.enter-room-btn');
  if (enterBtn) {
    enterRoom(enterBtn.dataset.roomId, {
      autoJoin: true,
      blockOnConflict: false,
      fromRoomList: true,
    });
    return;
  }
  const delBtn = e.target.closest('.delete-room-btn');
  if (delBtn) {
    deleteRoom(delBtn.dataset.roomId, false);
  }
});

el.perspectiveSelect.addEventListener('change', () => {
  setActivePerspective(el.perspectiveSelect.value);
  appState.showIdentity = false;
  appState.unchangedPolls = 0;
  appState.lastActivityAt = Date.now();
  appState.pollPausedIdle = false;
  if (el.roomMoreMenu) el.roomMoreMenu.open = false;
  refreshRoomState({ silent: false, manual: false });
});

el.autoRefreshToggle.addEventListener('change', () => {
  appState.autoRefresh = el.autoRefreshToggle.checked;
  localStorage.setItem(STORAGE_AUTOREFRESH_KEY, String(appState.autoRefresh));
  if (appState.autoRefresh) startPolling();
  else {
    appState.pollPausedIdle = false;
    stopPolling();
    updatePollingUi();
  }
});

el.manualRefreshBtn.addEventListener('click', () => {
  if (el.roomMoreMenu) el.roomMoreMenu.open = false;
  refreshRoomState({ silent: false, manual: true });
});

if (el.resumePollBtn) {
  el.resumePollBtn.addEventListener('click', () => {
    appState.unchangedPolls = 0;
    appState.lastActivityAt = Date.now();
    appState.pollPausedIdle = false;
    refreshRoomState({ silent: false, manual: true });
  });
}

el.copyInviteBtn.addEventListener('click', async () => {
  const shareUrl = `${window.location.origin}/?room=${encodeURIComponent(appState.roomId)}`;
  const hasPw = Boolean(appState.roomState?.hasPassword);
  try {
    await navigator.clipboard.writeText(shareUrl);
    showToast(
      hasPw ? '邀请链接已复制（密码房间，请同时告知好友房间密码）' : '邀请链接已复制到剪贴板',
      'success'
    );
  } catch {
    showToast(`邀请链接：${shareUrl}`, 'info');
  }
});

if (el.playersList) {
  el.playersList.addEventListener('click', async (e) => {
    const kickBtn = e.target.closest('.kick-btn');
    if (!kickBtn) return;
    const target = kickBtn.dataset.player;
    if (!target || appState.isSubmitting) return;
    if (!window.confirm(`确定将玩家「${target}」踢出房间吗？`)) return;
    await runRoomAction('kick', { target }, `已将「${target}」移出房间`);
  });
}

el.backHomeBtn.addEventListener('click', () => leaveToHome());
el.deleteCurrentRoomBtn.addEventListener('click', () => {
  if (el.roomMoreMenu) el.roomMoreMenu.open = false;
  deleteRoom(appState.roomId, true);
});

function toggleIdentityReveal() {
  if (el.toggleIdentityBtn.disabled) return;
  appState.showIdentity = !appState.showIdentity;
  if (appState.roomState) renderIdentityCard(appState.roomState);
}

el.toggleIdentityBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleIdentityReveal();
});

if (el.identityHeadBar) {
  el.identityHeadBar.addEventListener('click', () => {
    toggleIdentityReveal();
  });
}

el.actionBody.addEventListener('change', async (e) => {
  const target = e.target;
  if (target.name === 'configMode') {
    await runRoomAction('config', { mode: target.value }, '已切换板子模式');
  } else if (target.classList.contains('cfg-check')) {
    const key = target.dataset.key;
    await runRoomAction('config', { [key]: target.checked }, '已更新房间配置');
  }
});

el.actionBody.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target && e.target.id === 'seatNicknameInput') {
    e.preventDefault();
    document.getElementById('seatJoinBtn')?.click();
  }
});

el.actionBody.addEventListener('click', async (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;

  if (btn.id === 'seatJoinBtn') {
    if (appState.isSubmitting || !appState.roomId) return;
    const seatInput = document.getElementById('seatNicknameInput');
    const chosen = seatInput ? seatInput.value.trim() : '';
    if (!chosen) {
      showToast('请输入你的唯一玩家昵称', 'error');
      if (seatInput) seatInput.focus();
      return;
    }
    const targetRoom = appState.roomId;
    appState.isSubmitting = true;
    const reqSeq = ++appState.latestStateSeq;
    try {
      const data = await apiFetch(`/api/rooms/${encodeURIComponent(targetRoom)}/join`, {
        method: 'POST',
        body: { player: chosen },
      });
      if (appState.roomId !== targetRoom || reqSeq !== appState.latestStateSeq) return;
      const canonicalName = findPlayerByKey(data.state.players, chosen)?.name || chosen;
      setHomeNickname(canonicalName);
      rememberJoinedRoom(targetRoom, canonicalName);
      appState.nameConflictNotice = '';
      appState.suggestedSeatName = '';
      appState.roomState = data.state;
      appState.selectedTeam = [];
      appState.selectedTarget = '';
      renderRoom();
      resetPollingCadence();
      showToast(`已以「${canonicalName}」加入房间`, 'success');
    } catch (err) {
      if (appState.roomId !== targetRoom) return;
      if (err.code === 'ROOM_NOT_FOUND' || err.status === 404) {
        showToast('该房间已不存在或已被删除', 'error');
        leaveToHome();
        return;
      }
      showToast(err.message, 'error');
      const freshInput = document.getElementById('seatNicknameInput');
      if (freshInput) {
        freshInput.focus();
        freshInput.select();
      }
      if (
        !appState.pollTimer &&
        !appState.isFetching &&
        appState.autoRefresh &&
        !document.hidden &&
        !appState.pollPausedIdle
      ) {
        scheduleNextPoll();
      }
    } finally {
      appState.isSubmitting = false;
    }
  } else if (btn.id === 'leaveRoomBtn') {
    const prevRoom = appState.roomId;
    const prevName = appState.playerName;
    const ok = await runRoomAction('leave', {}, '已离开座位');
    if (ok) {
      forgetJoinedRoom(prevRoom);
      appState.playerName = '';
      appState.suggestedSeatName = prevName || appState.homeNickname;
      appState.nameConflictNotice = '';
      renderRoom();
    }
  } else if (btn.id === 'fillBotsBtn') {
    if (appState.isSubmitting || !appState.roomId) return;
    const s = appState.roomState;
    if (!s) return;
    const targetRoom = appState.roomId;
    const reqSeq = ++appState.latestStateSeq;
    const takenKeys = new Set(s.players.map((p) => normalizePlayerKey(p.name)));
    let idx = 1;
    let addedAny = false;
    appState.isSubmitting = true;
    try {
      let currentCount = s.playerCount;
      while (currentCount < 5 && idx <= 50) {
        if (appState.roomId !== targetRoom || reqSeq !== appState.latestStateSeq) return;
        const candidate = `玩家${idx}`;
        idx += 1;
        const candidateKey = normalizePlayerKey(candidate);
        if (takenKeys.has(candidateKey)) continue;
        try {
          const res = await apiFetch(`/api/rooms/${encodeURIComponent(targetRoom)}/join`, {
            method: 'POST',
            body: { player: candidate },
          });
          if (appState.roomId !== targetRoom || reqSeq !== appState.latestStateSeq) return;
          addedAny = true;
          takenKeys.add(candidateKey);
          appState.roomState = res.state;
          currentCount = res.state.playerCount;
        } catch (joinErr) {
          if (appState.roomId !== targetRoom || reqSeq !== appState.latestStateSeq) return;
          if (joinErr.code === 'DUPLICATE_PLAYER_NAME') {
            takenKeys.add(candidateKey);
            continue;
          }
          throw joinErr;
        }
      }
      if (appState.roomId !== targetRoom || reqSeq !== appState.latestStateSeq) return;
      renderRoom();
      resetPollingCadence();
      showToast('已补齐至 5 名玩家', 'success');
    } catch (err) {
      if (appState.roomId !== targetRoom || reqSeq !== appState.latestStateSeq) return;
      if (err.code === 'ROOM_NOT_FOUND' || err.status === 404) {
        showToast('该房间已不存在或已被删除', 'error');
        leaveToHome();
        return;
      }
      if (addedAny) renderRoom();
      showToast(err.message, 'error');
      if (
        !appState.pollTimer &&
        !appState.isFetching &&
        appState.autoRefresh &&
        !document.hidden &&
        !appState.pollPausedIdle
      ) {
        scheduleNextPoll();
      }
    } finally {
      appState.isSubmitting = false;
    }
  } else if (btn.id === 'startGameBtn') {
    appState.judgeConfirmed = false;
    el.judgeModal.classList.add('hidden');
    const isSeated = Boolean(appState.roomState?.players?.some((p) => p.name === appState.playerName));
    await runRoomAction(
      'start',
      {},
      isSeated ? '游戏已开始，已展示你的秘密身份（可随时点击“隐藏身份”防窥）' : '游戏已开始'
    );
  } else if (btn.classList.contains('team-member-btn')) {
    const name = btn.dataset.player;
    const reqSize = appState.roomState?.requiredTeamSize || 0;
    const idx = appState.selectedTeam.indexOf(name);
    if (idx >= 0) {
      appState.selectedTeam.splice(idx, 1);
    } else if (appState.selectedTeam.length < reqSize) {
      appState.selectedTeam.push(name);
    }
    renderActionPanel(appState.roomState);
  } else if (btn.id === 'submitTeamBtn') {
    await runRoomAction('propose', { team: appState.selectedTeam }, '已提交出队名单');
  } else if (btn.id === 'voteApproveBtn') {
    await runRoomAction('vote', { approve: true }, '已投：赞成出队');
  } else if (btn.id === 'voteRejectBtn') {
    await runRoomAction('vote', { approve: false }, '已投：反对出队');
  } else if (btn.id === 'questSuccessBtn') {
    await runRoomAction('quest', { success: true }, '已提交：任务成功');
  } else if (btn.id === 'questFailBtn') {
    await runRoomAction('quest', { success: false }, '已提交：任务失败');
  } else if (btn.classList.contains('target-btn')) {
    appState.selectedTarget = btn.dataset.target;
    renderActionPanel(appState.roomState);
  } else if (btn.id === 'submitLadyBtn') {
    await runRoomAction('lady', { target: appState.selectedTarget }, '已完成湖中女神查验');
  } else if (btn.id === 'submitAssassinateBtn') {
    await runRoomAction('assassinate', { target: appState.selectedTarget }, '刺杀判定已完成');
  } else if (btn.id === 'playAgainBtn') {
    appState.judgeConfirmed = false;
    el.judgeModal.classList.add('hidden');
    await runRoomAction(
      'reset',
      { autoStart: true },
      '新一局已开始！已为你展示新的秘密身份'
    );
  } else if (btn.id === 'resetToLobbyBtn' || btn.id === 'resetRoomBtn') {
    appState.showIdentity = false;
    appState.judgeConfirmed = false;
    el.judgeModal.classList.add('hidden');
    await runRoomAction('reset', { autoStart: false }, '房间已重置，可开始新一局');
  } else if (btn.id === 'exitAfterGameBtn') {
    const prevRoom = appState.roomId;
    const ok = await runRoomAction('leave', {}, '已退出房间');
    if (ok) {
      forgetJoinedRoom(prevRoom);
      leaveToHome();
    }
  } else if (btn.id === 'dissolveAfterGameBtn') {
    await deleteRoom(appState.roomId, true);
  } else if (btn.id === 'backHomeFromFinishedBtn') {
    leaveToHome();
  }
});

document.getElementById('historyTabGroup').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab-btn');
  if (!btn) return;
  appState.activeTab = btn.dataset.tab;
  document.querySelectorAll('#historyTabGroup .tab-btn').forEach((b) => {
    b.classList.toggle('active', b === btn);
  });
  if (appState.roomState) renderHistoryPanel(appState.roomState);
});

el.openJudgeBtn.addEventListener('click', () => {
  if (el.roomMoreMenu) el.roomMoreMenu.open = false;
  el.judgeModal.classList.remove('hidden');
  if (appState.judgeConfirmed) {
    loadJudgeView();
  } else {
    el.judgeModalWarning.classList.remove('hidden');
    el.judgeModalContent.classList.add('hidden');
  }
});

if (el.openRulesInRoomBtn) {
  el.openRulesInRoomBtn.addEventListener('click', () => {
    if (el.roomMoreMenu) el.roomMoreMenu.open = false;
    openRulesModal('roles');
  });
}

document.addEventListener('click', (e) => {
  if (el.roomMoreMenu && el.roomMoreMenu.open && !el.roomMoreMenu.contains(e.target)) {
    el.roomMoreMenu.open = false;
  }
});

el.confirmRevealJudgeBtn.addEventListener('click', () => {
  appState.judgeConfirmed = true;
  loadJudgeView();
});

el.closeJudgeBtn.addEventListener('click', () => {
  el.judgeModal.classList.add('hidden');
});

el.judgeModal.addEventListener('click', (e) => {
  if (e.target === el.judgeModal) {
    el.judgeModal.classList.add('hidden');
  }
});

function switchRulesTab(tabKey) {
  document.querySelectorAll('.rules-tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.rulesTab === tabKey);
  });
  document.getElementById('rulesTabRoles').classList.toggle('hidden', tabKey !== 'roles');
  document.getElementById('rulesTabAllocation').classList.toggle('hidden', tabKey !== 'allocation');
  document.getElementById('rulesTabFlow').classList.toggle('hidden', tabKey !== 'flow');
}

function openRulesModal(tabKey = 'roles') {
  switchRulesTab(tabKey);
  el.rulesModal.classList.remove('hidden');
}

function closeRulesModal() {
  el.rulesModal.classList.add('hidden');
}

el.openRulesBtn.addEventListener('click', () => openRulesModal('roles'));
el.openRulesFromHomeBtn.addEventListener('click', () => openRulesModal('allocation'));
el.closeRulesBtn.addEventListener('click', () => closeRulesModal());

el.rulesModal.addEventListener('click', (e) => {
  if (e.target === el.rulesModal) {
    closeRulesModal();
    return;
  }
  const tabBtn = e.target.closest('.rules-tab-btn');
  if (tabBtn) {
    switchRulesTab(tabBtn.dataset.rulesTab);
  }
});

if (el.confirmPasswordBtn) {
  el.confirmPasswordBtn.addEventListener('click', () => submitPasswordModal());
}
if (el.passwordModalInput) {
  el.passwordModalInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitPasswordModal();
  });
}
if (el.cancelPasswordBtn) {
  el.cancelPasswordBtn.addEventListener('click', () => closePasswordModal(null));
}
if (el.closePasswordBtn) {
  el.closePasswordBtn.addEventListener('click', () => closePasswordModal(null));
}
if (el.passwordModal) {
  el.passwordModal.addEventListener('click', (e) => {
    if (e.target === el.passwordModal) closePasswordModal(null);
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (el.passwordModal && !el.passwordModal.classList.contains('hidden')) {
      closePasswordModal(null);
    }
    if (!el.rulesModal.classList.contains('hidden')) closeRulesModal();
    if (!el.judgeModal.classList.contains('hidden')) el.judgeModal.classList.add('hidden');
    if (el.roomMoreMenu && el.roomMoreMenu.open) el.roomMoreMenu.open = false;
  }
});

function handleWindowWake() {
  if (document.hidden || !appState.roomId || !appState.autoRefresh || activePasswordResolver) return;
  const now = Date.now();
  if (now - appState.lastWakeFetchAt < 1500) {
    if (!appState.pollTimer && !appState.isFetching && !appState.pollPausedIdle) {
      scheduleNextPoll();
    }
    return;
  }
  appState.lastWakeFetchAt = now;
  appState.unchangedPolls = 0;
  appState.lastActivityAt = now;
  appState.pollPausedIdle = false;
  if (!appState.isFetching && !appState.isSubmitting) {
    refreshRoomState({ silent: true });
  } else {
    scheduleNextPoll();
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopPolling();
  } else {
    handleWindowWake();
  }
});

window.addEventListener('focus', handleWindowWake);

// Init
(function init() {
  const docsCodeEl = document.querySelector('#apiDocsDetails .code-block code');
  if (docsCodeEl && window.location.origin) {
    docsCodeEl.textContent = docsCodeEl.textContent.replaceAll(
      'https://avalon.011203.xyz',
      window.location.origin
    );
  }
  el.nicknameInput.value = appState.homeNickname;
  el.autoRefreshToggle.checked = appState.autoRefresh;
  updatePollingUi();
  const params = new URLSearchParams(window.location.search);
  const initialRoom = params.get('room');
  if (initialRoom) {
    const cleanInitRoom = initialRoom.trim().toUpperCase();
    const isOwner = Boolean(getJoinedRooms()[cleanInitRoom]);
    enterRoom(cleanInitRoom, { autoJoin: false, fromInvite: !isOwner });
  } else {
    loadRoomsList();
  }
})();
