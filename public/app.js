'use strict';

const STORAGE_NICKNAME_KEY = 'avalon_judge_nickname';
const STORAGE_AUTOREFRESH_KEY = 'avalon_judge_autorefresh';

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
  activeTab: 'events',
  autoRefresh: localStorage.getItem(STORAGE_AUTOREFRESH_KEY) !== 'false',
  pollTimer: null,
  isFetching: false,
  isSubmitting: false,
  latestStateSeq: 0,
  judgeConfirmed: false,
};

const el = {
  toastBanner: document.getElementById('toastBanner'),
  homeView: document.getElementById('homeView'),
  roomView: document.getElementById('roomView'),
  nicknameInput: document.getElementById('nicknameInput'),
  customRoomIdInput: document.getElementById('customRoomIdInput'),
  createRoomBtn: document.getElementById('createRoomBtn'),
  joinRoomIdInput: document.getElementById('joinRoomIdInput'),
  joinRoomBtn: document.getElementById('joinRoomBtn'),
  refreshRoomsBtn: document.getElementById('refreshRoomsBtn'),
  roomsList: document.getElementById('roomsList'),

  roomCodeText: document.getElementById('roomCodeText'),
  phaseBadge: document.getElementById('phaseBadge'),
  playerCountBadge: document.getElementById('playerCountBadge'),
  copyInviteBtn: document.getElementById('copyInviteBtn'),
  perspectiveSelect: document.getElementById('perspectiveSelect'),
  autoRefreshToggle: document.getElementById('autoRefreshToggle'),
  manualRefreshBtn: document.getElementById('manualRefreshBtn'),
  openJudgeBtn: document.getElementById('openJudgeBtn'),
  deleteCurrentRoomBtn: document.getElementById('deleteCurrentRoomBtn'),
  backHomeBtn: document.getElementById('backHomeBtn'),

  scoreSummaryText: document.getElementById('scoreSummaryText'),
  inGameRolesText: document.getElementById('inGameRolesText'),
  rejectTrackDots: document.getElementById('rejectTrackDots'),
  rejectTrackText: document.getElementById('rejectTrackText'),
  questTrack: document.getElementById('questTrack'),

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

async function apiFetch(path, options = {}) {
  const fetchOptions = {
    method: options.method || 'GET',
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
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
  const clean = String(name || '').trim();
  if (!clean) return;
  appState.playerName = clean;
}

function startPolling() {
  stopPolling();
  if (!appState.roomId || !appState.autoRefresh) return;
  appState.pollTimer = setInterval(() => {
    if (!document.hidden && appState.roomId && !appState.isFetching && !appState.isSubmitting) {
      refreshRoomState({ silent: true });
    }
  }, 3000);
}

function stopPolling() {
  if (appState.pollTimer) {
    clearInterval(appState.pollTimer);
    appState.pollTimer = null;
  }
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
  el.roomsList.innerHTML = rooms
    .map(
      (r) => `
      <div class="room-row">
        <div class="room-row-info">
          <div>
            <strong>${escapeHtml(r.roomId)}</strong>
            <span class="pill pill-muted">${escapeHtml(r.phaseLabel)}</span>
          </div>
          <div class="muted-text">
            ${r.playerCount} 人 · 好人 ${r.goodWins} : ${r.evilWins} 坏人 · 更新于 ${escapeHtml(formatTime(r.updatedAt))}
          </div>
        </div>
        <div class="room-row-actions">
          <button class="btn btn-secondary btn-sm enter-room-btn" type="button" data-room-id="${escapeHtml(r.roomId)}">
            进入
          </button>
          <button class="btn btn-danger btn-sm delete-room-btn" type="button" data-room-id="${escapeHtml(r.roomId)}">
            删除
          </button>
        </div>
      </div>
    `
    )
    .join('');
}

async function deleteRoom(roomId, fromRoomView = false) {
  const cleanRoom = String(roomId || '').trim().toUpperCase();
  if (!cleanRoom) return;
  if (!window.confirm(`确定要彻底删除房间 ${cleanRoom} 吗？删除后对局数据将无法恢复。`)) {
    return;
  }
  try {
    await apiFetch(`/api/rooms/${encodeURIComponent(cleanRoom)}`, { method: 'DELETE' });
    showToast(`房间 ${cleanRoom} 已删除`, 'success');
    if (fromRoomView || appState.roomId === cleanRoom) {
      leaveToHome();
    } else {
      await loadRoomsList();
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function enterRoom(roomId, joinIfLobby = false) {
  const cleanRoom = String(roomId || '').trim().toUpperCase();
  if (!cleanRoom) {
    showToast('请输入房间号', 'error');
    return;
  }
  const nickname = el.nicknameInput.value.trim() || appState.homeNickname || '玩家1';
  if (joinIfLobby) {
    setHomeNickname(nickname);
  } else {
    appState.homeNickname = nickname;
    setActivePerspective(nickname);
  }

  const enterSeq = ++appState.latestStateSeq;

  try {
    let data = await apiFetch(
      `/api/rooms/${encodeURIComponent(cleanRoom)}/state?player=${encodeURIComponent(appState.playerName)}`
    );
    if (
      joinIfLobby &&
      data.state.phase === 'lobby' &&
      !data.state.players.some((p) => p.name === appState.playerName) &&
      data.state.playerCount < 10
    ) {
      data = await apiFetch(`/api/rooms/${encodeURIComponent(cleanRoom)}/join`, {
        method: 'POST',
        body: { player: appState.playerName },
      });
    }

    if (enterSeq !== appState.latestStateSeq) return;

    appState.roomId = cleanRoom;
    appState.roomState = data.state;
    appState.showIdentity = false;
    appState.judgeConfirmed = false;
    appState.selectedTeam = [];
    appState.selectedTarget = '';
    syncUrlRoom(cleanRoom);
    el.homeView.classList.add('hidden');
    el.roomView.classList.remove('hidden');
    renderRoom();
    startPolling();
  } catch (err) {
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
  appState.roomId = null;
  appState.roomState = null;
  appState.showIdentity = false;
  appState.judgeConfirmed = false;
  appState.playerName = appState.homeNickname;
  el.nicknameInput.value = appState.homeNickname;
  el.judgeModal.classList.add('hidden');
  syncUrlRoom(null);
  el.roomView.classList.add('hidden');
  el.homeView.classList.remove('hidden');
  loadRoomsList();
}

async function refreshRoomState({ silent = false } = {}) {
  const targetRoom = appState.roomId;
  const targetPlayer = appState.playerName;
  if (!targetRoom) return;
  const reqSeq = ++appState.latestStateSeq;
  appState.isFetching = true;
  try {
    const data = await apiFetch(
      `/api/rooms/${encodeURIComponent(targetRoom)}/state?player=${encodeURIComponent(targetPlayer)}`
    );
    if (
      reqSeq !== appState.latestStateSeq ||
      appState.roomId !== targetRoom ||
      appState.playerName !== targetPlayer
    ) {
      return;
    }
    const prevVersion = appState.roomState?.version;
    const prevPhase = appState.roomState?.phase;
    appState.roomState = data.state;
    if (prevPhase !== data.state.phase) {
      appState.selectedTeam = [];
      appState.selectedTarget = '';
      if (prevPhase === 'lobby' || data.state.phase === 'lobby') {
        appState.showIdentity = false;
        appState.judgeConfirmed = false;
        el.judgeModal.classList.add('hidden');
      }
    }
    if (prevVersion !== data.state.version || !silent) {
      renderRoom();
    }
  } catch (err) {
    if (appState.roomId !== targetRoom) return;
    if (err.code === 'ROOM_NOT_FOUND' || err.status === 404) {
      showToast('该房间已不存在或已被删除', 'error');
      leaveToHome();
      return;
    }
    if (!silent) showToast(err.message, 'error');
  } finally {
    appState.isFetching = false;
  }
}

async function runRoomAction(endpoint, body, successMessage) {
  const targetRoom = appState.roomId;
  if (!targetRoom || appState.isSubmitting) return;
  appState.isSubmitting = true;
  const reqSeq = ++appState.latestStateSeq;
  try {
    const data = await apiFetch(`/api/rooms/${encodeURIComponent(targetRoom)}/${endpoint}`, {
      method: 'POST',
      body: { player: appState.playerName, ...body },
    });
    if (appState.roomId !== targetRoom || reqSeq !== appState.latestStateSeq) {
      return;
    }
    const prevPhase = appState.roomState?.phase;
    appState.roomState = data.state;
    appState.selectedTeam = [];
    appState.selectedTarget = '';
    if (prevPhase && prevPhase !== data.state.phase && (prevPhase === 'lobby' || data.state.phase === 'lobby')) {
      appState.showIdentity = false;
      appState.judgeConfirmed = false;
      el.judgeModal.classList.add('hidden');
    }
    renderRoom();
    if (successMessage) showToast(successMessage, 'success');
  } catch (err) {
    if (appState.roomId !== targetRoom) return;
    if (err.code === 'ROOM_NOT_FOUND' || err.status === 404) {
      showToast('该房间已不存在或已被删除', 'error');
      leaveToHome();
      return;
    }
    showToast(err.message, 'error');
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
  el.playerCountBadge.textContent = `${s.playerCount} 人`;
  el.versionBadge.textContent = `v${s.version}`;
  el.scoreSummaryText.textContent = `好人 ${s.goodWins} : ${s.evilWins} 坏人`;
  if (s.phase !== 'lobby' && s.plannedRoles && s.plannedRoles.length) {
    el.inGameRolesText.textContent = `本局板子：${formatPlannedRolesText(s.plannedRoles)}${
      s.config.ladyOfLake ? ' · 含湖中女神' : ''
    }`;
    el.inGameRolesText.classList.remove('hidden');
  } else {
    el.inGameRolesText.textContent = '';
    el.inGameRolesText.classList.add('hidden');
  }

  // Perspective switcher
  const options = [];
  const seatedNames = new Set(s.players.map((p) => p.name));
  for (const p of s.players) {
    options.push(p.name);
  }
  if (!seatedNames.has(appState.playerName)) {
    options.unshift(appState.playerName);
  }
  el.perspectiveSelect.innerHTML = options
    .map(
      (name) =>
        `<option value="${escapeHtml(name)}" ${name === appState.playerName ? 'selected' : ''}>${escapeHtml(name)}${
          seatedNames.has(name) ? '' : '（未入座）'
        }</option>`
    )
    .join('');

  // Reject track
  el.rejectTrackText.textContent = `${s.rejectTrack} / 5`;
  el.rejectTrackDots.innerHTML = Array.from({ length: 5 }, (_, i) =>
    `<span class="reject-dot ${i < s.rejectTrack ? 'filled' : ''}"></span>`
  ).join('');

  // Quest track
  if (!s.questPlan.length) {
    el.questTrack.innerHTML =
      '<div class="empty-state" style="grid-column: 1 / -1">集齐 5 至 10 名玩家后将显示 5 轮任务人数规模</div>';
  } else {
    el.questTrack.innerHTML = s.questPlan
      .map((q) => {
        let cls = 'quest-node';
        let statusLabel = '未开始';
        if (q.status === 'current') {
          cls += ' current';
          statusLabel = '进行中';
        } else if (q.result) {
          cls += q.result.passed ? ' passed' : ' failed';
          statusLabel = q.result.passed
            ? `成功 (${q.result.successCount}成/${q.result.failCount}败)`
            : `失败 (${q.result.successCount}成/${q.result.failCount}败)`;
        }
        return `
          <div class="${cls}">
            <div class="quest-title">第 ${q.questNumber} 轮</div>
            <div class="quest-size">${q.teamSize} 人</div>
            <div class="quest-sub ${q.requiredFails > 1 ? 'two-fails' : ''}">
              ${q.requiredFails > 1 ? '需 2 败失败' : '1 败即失败'}
            </div>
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
    el.toggleIdentityBtn.disabled = true;
    el.toggleIdentityBtn.textContent = '开局后可查看';
    el.identityBody.innerHTML = '<div class="identity-hidden-box">游戏尚未开始，发牌后可在此点击查看自己的秘密身份与夜间视野。</div>';
    return;
  }

  const pv = s.privateView;
  if (!pv) {
    el.toggleIdentityBtn.disabled = true;
    el.toggleIdentityBtn.textContent = '旁观视角';
    el.identityBody.innerHTML = `<div class="identity-hidden-box">当前视角「${escapeHtml(
      appState.playerName
    )}」未在本局座位中，可在右上角切换视角查看对应玩家。</div>`;
    return;
  }

  el.toggleIdentityBtn.disabled = false;
  el.toggleIdentityBtn.textContent = appState.showIdentity ? '隐藏我的身份' : '点击显示我的身份';

  if (!appState.showIdentity) {
    el.identityBody.innerHTML = `<div class="identity-hidden-box">身份已隐藏（当前视角：<strong>${escapeHtml(
      pv.player
    )}</strong>）。确认周围无人偷窥后点击右上角按钮查看。</div>`;
    return;
  }

  const visionHtml = pv.vision.length
    ? `<ul class="vision-list">${pv.vision
        .map(
          (v) =>
            `<li class="vision-chip">${escapeHtml(v.name)} · <span class="muted-text">${escapeHtml(
              v.label
            )}</span></li>`
        )
        .join('')}</ul>`
    : '<p class="muted-text" style="margin-top:8px">夜间视野：无可见目标</p>';

  const ladyHtml = pv.ladyResults.length
    ? `<div style="margin-top:10px"><strong>湖中女神查验记录：</strong>${pv.ladyResults
        .map(
          (item) =>
            `<span class="pill ${item.alignment === 'good' ? 'pill-good' : 'pill-evil'}" style="margin-left:6px">第${
              item.afterQuest
            }轮后 ${escapeHtml(item.target)} = ${item.alignment === 'good' ? '好人' : '坏人'}</span>`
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
              )}" width="120" height="120" />`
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
          <div style="margin-top:10px">
            <strong style="font-size:0.86rem">夜间信息：</strong>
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

  if (s.phase === 'lobby') {
    el.actionTitle.textContent = '等待阶段 · 人员与板子配置';
    const isAuto = s.config.mode === 'auto';
    const joinBtnHtml = me
      ? `<button id="leaveRoomBtn" class="btn btn-ghost" type="button">离开座位</button>`
      : `<div class="inline-row" style="flex:1;min-width:220px">
          <input id="seatNicknameInput" type="text" maxlength="24" value="${escapeHtml(
            appState.playerName
          )}" placeholder="输入你的昵称" autocomplete="off" />
          <button id="seatJoinBtn" class="btn btn-primary" type="button">加入座位</button>
        </div>`;

    const botBtnHtml =
      s.playerCount < 5
        ? `<button id="fillBotsBtn" class="btn btn-secondary" type="button">补齐测试玩家至 5 人</button>`
        : '';

    el.actionBody.innerHTML = `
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
        <button id="startGameBtn" class="btn btn-primary" type="button" ${
          s.configValidation.valid ? '' : 'disabled'
        }>发牌并开始游戏</button>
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
        <p>当前队长为 <strong style="color:var(--gold)">${escapeHtml(
          s.currentLeader
        )}</strong>，需要选择 <strong>${reqSize}</strong> 名玩家执行第 ${s.questNumber} 轮任务。</p>
        <p class="muted-text">等待队长提交出队名单...</p>
      `;
      return;
    }

    const validSet = new Set(s.players.map((p) => p.name));
    appState.selectedTeam = appState.selectedTeam.filter((n) => validSet.has(n));

    el.actionBody.innerHTML = `
      <p>你是本轮队长！请选择 <strong>${reqSize}</strong> 名出队玩家（已选 ${
        appState.selectedTeam.length
      } / ${reqSize}）：</p>
      <div class="team-picker">
        ${s.players
          .map((p) => {
            const selected = appState.selectedTeam.includes(p.name);
            return `<button type="button" class="pick-btn team-member-btn ${
              selected ? 'selected' : ''
            }" data-player="${escapeHtml(p.name)}">${escapeHtml(p.name)}</button>`;
          })
          .join('')}
      </div>
      <div class="action-buttons">
        <button id="submitTeamBtn" class="btn btn-primary" type="button" ${
          appState.selectedTeam.length === reqSize ? '' : 'disabled'
        }>提交出队名单</button>
      </div>
    `;
    return;
  }

  if (s.phase === 'team_vote') {
    el.actionTitle.textContent = `第 ${s.questNumber} 轮 · 全员组队投票`;
    const votedCount = s.teamVoteProgress.votedCount;
    const total = s.teamVoteProgress.totalPlayers;
    const myVoted = me ? me.hasVotedTeam : false;

    el.actionBody.innerHTML = `
      <p>队长 <strong>${escapeHtml(s.currentLeader)}</strong> 提名出队名单：
        <strong style="color:var(--gold)">${s.proposedTeam.map(escapeHtml).join('、')}</strong>
      </p>
      <p class="muted-text">当前投票进度：<strong>${votedCount} / ${total}</strong> 人已投票（全部投票后自动公开并裁决）</p>
      <div class="action-buttons">
        ${
          !me
            ? '<span class="muted-text">你当前处于旁观视角，无法投票</span>'
            : myVoted
            ? '<span class="pill pill-good">你已提交投票，等待其他玩家...</span>'
            : `
              <button id="voteApproveBtn" class="btn btn-good" type="button">赞成出队</button>
              <button id="voteRejectBtn" class="btn btn-danger" type="button">反对出队</button>
            `
        }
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
    const isGood = s.privateView?.alignment === 'good';

    el.actionBody.innerHTML = `
      <p>任务小队成员：<strong style="color:var(--gold)">${s.proposedTeam
        .map(escapeHtml)
        .join('、')}</strong></p>
      <p class="muted-text">当前执行进度：<strong>${subCount} / ${totalTeam}</strong> 人已提交任务卡（全员提交后自动洗牌计票，不公开个人出票）</p>
      <div class="action-buttons">
        ${
          !onTeam
            ? '<span class="muted-text">你不在本轮任务小队中，等待出队成员完成任务...</span>'
            : mySubmitted
            ? '<span class="pill pill-good">你已提交任务卡，等待队友...</span>'
            : `
              <button id="questSuccessBtn" class="btn btn-good" type="button">投：任务成功</button>
              <button id="questFailBtn" class="btn btn-danger" type="button" ${
                isGood ? 'disabled title="规则限制：好人阵营只能投任务成功"' : ''
              }>投：任务失败</button>
            `
        }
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
            ? `<img class="lady-portrait" src="${ladyImg}" alt="湖中女神" width="76" height="76" />`
            : ''
        }
        <div>
          <p style="margin:0 0 4px">
            ${
              isHolder
                ? '你持有<strong>湖中女神</strong>！请选择一名尚未持有过湖中女神的玩家查验其真实阵营。'
                : `当前湖中女神持有者为 <strong style="color:var(--gold)">${escapeHtml(
                    s.ladyHolder
                  )}</strong>，正在选择查验目标...`
            }
          </p>
          <p class="muted-text">查验仅告知好人/坏人阵营且只对查验者可见，随后信物自动移交被查验者。</p>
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

    el.actionBody.innerHTML = `
      ${ladyBannerHtml}
      <div class="team-picker">
        ${s.ladyEligibleTargets
          .map((name) => {
            const selected = appState.selectedTarget === name;
            return `<button type="button" class="pick-btn target-btn ${
              selected ? 'selected' : ''
            }" data-target="${escapeHtml(name)}">${escapeHtml(name)}</button>`;
          })
          .join('')}
      </div>
      <div class="action-buttons">
        <button id="submitLadyBtn" class="btn btn-primary" type="button" ${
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
        <p>好人阵营已完成 3 次任务！现在由刺客 <strong style="color:var(--evil)">${escapeHtml(
          s.assassinPlayer || '未知'
        )}</strong> 选择一名玩家进行刺杀...</p>
      `;
      return;
    }

    const knownEvil = new Set((s.privateView?.vision || []).map((v) => v.name));
    const targets = s.players
      .filter((p) => p.name !== appState.playerName && !knownEvil.has(p.name))
      .map((p) => p.name);
    if (!targets.includes(appState.selectedTarget)) {
      appState.selectedTarget = '';
    }

    el.actionBody.innerHTML = `
      <p>你是刺客！好人已达成 3 次任务成功，刺中「梅林」即可逆转获胜。请选择你的刺杀目标<span class="muted-text">（已自动排除自己与夜间已知的坏人队友）</span>：</p>
      <div class="team-picker">
        ${targets
          .map((name) => {
            const selected = appState.selectedTarget === name;
            return `<button type="button" class="pick-btn target-btn ${
              selected ? 'selected' : ''
            }" data-target="${escapeHtml(name)}">${escapeHtml(name)}</button>`;
          })
          .join('')}
      </div>
      <div class="action-buttons">
        <button id="submitAssassinateBtn" class="btn btn-danger" type="button" ${
          appState.selectedTarget ? '' : 'disabled'
        }>执行刺杀</button>
      </div>
    `;
    return;
  }

  // finished
  el.actionTitle.textContent = '终局裁决 · 全场复盘';
  el.actionBody.innerHTML = `
    <div class="winner-banner ${s.winner}">
      <h3>${escapeHtml(s.winnerName)}获胜！</h3>
      <p style="margin:0">${escapeHtml(s.winReasonText)}</p>
      ${
        s.assassination
          ? `<p class="muted-text" style="margin-top:6px">刺杀详情：刺客「${escapeHtml(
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
                          )}" width="32" height="32" loading="lazy" />`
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
    <div class="action-buttons">
      <button id="resetRoomBtn" class="btn btn-primary" type="button">再来一局（保留玩家）</button>
    </div>
  `;
}

function renderPlayersList(s) {
  el.ladyStatusText.textContent = s.ladyHolder ? `湖中女神：${s.ladyHolder}` : '';
  el.playersList.innerHTML = s.players
    .map((p) => {
      const tags = [];
      if (p.isHost) tags.push('<span class="mini-tag">房主</span>');
      if (p.isLeader) tags.push('<span class="mini-tag leader">队长</span>');
      if (p.isOnProposedTeam) tags.push('<span class="mini-tag team">出队</span>');
      if (s.phase === 'team_vote' && p.hasVotedTeam) tags.push('<span class="mini-tag voted">已投票</span>');
      if (s.phase === 'quest_vote' && p.isOnProposedTeam && p.hasSubmittedQuest) {
        tags.push('<span class="mini-tag voted">已交任务</span>');
      }
      if (p.hasLadyOfLake) tags.push('<span class="mini-tag lady">湖中女神</span>');
      if (s.phase === 'finished' && p.roleName) {
        tags.push(
          `<span class="pill ${p.alignment === 'good' ? 'pill-good' : 'pill-evil'}">${escapeHtml(
            p.roleName
          )}</span>`
        );
      }

      return `
        <div class="player-tile ${p.name === appState.playerName ? 'is-self' : ''}">
          <div class="player-tile-head">
            <span class="player-name">#${p.seat + 1} ${escapeHtml(p.name)}</span>
          </div>
          <div class="player-badges">${tags.join('') || '<span class="mini-tag">等待中</span>'}</div>
        </div>
      `;
    })
    .join('');
}

function renderHistoryPanel(s) {
  if (appState.activeTab === 'events') {
    const events = [...s.events].reverse();
    el.historyPanel.innerHTML = events.length
      ? events
          .map(
            (ev) => `
          <div class="log-item">
            <div class="log-meta">#${ev.seq} · ${escapeHtml(formatTime(ev.timestamp))}</div>
            <div>${escapeHtml(ev.message)}</div>
          </div>
        `
          )
          .join('')
      : '<div class="empty-state">暂无事件</div>';
    return;
  }

  if (appState.activeTab === 'proposals') {
    const proposals = [...s.proposalHistory].reverse();
    el.historyPanel.innerHTML = proposals.length
      ? proposals
          .map((item) => {
            const approveList = [];
            const rejectList = [];
            for (const [player, ok] of Object.entries(item.votes)) {
              if (ok) approveList.push(player);
              else rejectList.push(player);
            }
            return `
            <div class="log-item">
              <div class="log-meta">第 ${item.questNumber} 轮 · 第 ${item.proposalNumber} 次提名 · 队长 ${escapeHtml(
              item.leader
            )}</div>
              <div>
                出队：[${item.team.map(escapeHtml).join('、')}] →
                <strong style="color:${item.approved ? '#34d399' : '#f87171'}">${
              item.approved ? '通过' : '否决'
            }</strong>
                (${item.approveCount}:${item.rejectCount})
              </div>
              <div class="muted-text" style="margin-top:4px">
                赞成：${approveList.length ? approveList.map(escapeHtml).join('、') : '无'} ｜
                反对：${rejectList.length ? rejectList.map(escapeHtml).join('、') : '无'}
              </div>
            </div>
          `;
          })
          .join('')
      : '<div class="empty-state">尚无已结算的组队投票</div>';
    return;
  }

  const quests = [...s.questHistory].reverse();
  el.historyPanel.innerHTML = quests.length
    ? quests
        .map(
          (q) => `
        <div class="log-item">
          <div class="log-meta">第 ${q.questNumber} 轮任务 · 队长 ${escapeHtml(q.leader)}</div>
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
        .join('')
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
  setHomeNickname(nickname);
  const customId = el.customRoomIdInput.value.trim().toUpperCase();
  appState.isSubmitting = true;
  try {
    const data = await apiFetch('/api/rooms', {
      method: 'POST',
      body: {
        host: appState.playerName,
        ...(customId ? { roomId: customId } : {}),
      },
    });
    el.customRoomIdInput.value = '';
    await enterRoom(data.roomId, false);
    showToast(`房间 ${data.roomId} 创建成功`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    appState.isSubmitting = false;
  }
});

el.customRoomIdInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') el.createRoomBtn.click();
});

el.joinRoomBtn.addEventListener('click', () => {
  enterRoom(el.joinRoomIdInput.value, true);
});

el.joinRoomIdInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') el.joinRoomBtn.click();
});

el.refreshRoomsBtn.addEventListener('click', () => loadRoomsList());

el.roomsList.addEventListener('click', (e) => {
  const enterBtn = e.target.closest('.enter-room-btn');
  if (enterBtn) {
    enterRoom(enterBtn.dataset.roomId, true);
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
  refreshRoomState();
});

el.autoRefreshToggle.addEventListener('change', () => {
  appState.autoRefresh = el.autoRefreshToggle.checked;
  localStorage.setItem(STORAGE_AUTOREFRESH_KEY, String(appState.autoRefresh));
  if (appState.autoRefresh) startPolling();
  else stopPolling();
});

el.manualRefreshBtn.addEventListener('click', () => refreshRoomState());

el.copyInviteBtn.addEventListener('click', async () => {
  const shareUrl = `${window.location.origin}/?room=${encodeURIComponent(appState.roomId)}`;
  try {
    await navigator.clipboard.writeText(shareUrl);
    showToast('邀请链接已复制到剪贴板', 'success');
  } catch {
    showToast(`邀请链接：${shareUrl}`, 'info');
  }
});

el.backHomeBtn.addEventListener('click', () => leaveToHome());
el.deleteCurrentRoomBtn.addEventListener('click', () => deleteRoom(appState.roomId, true));

el.toggleIdentityBtn.addEventListener('click', () => {
  appState.showIdentity = !appState.showIdentity;
  if (appState.roomState) renderIdentityCard(appState.roomState);
});

el.actionBody.addEventListener('change', async (e) => {
  const target = e.target;
  if (target.name === 'configMode') {
    await runRoomAction('config', { mode: target.value }, '已切换板子模式');
  } else if (target.classList.contains('cfg-check')) {
    const key = target.dataset.key;
    await runRoomAction('config', { [key]: target.checked }, '已更新房间配置');
  }
});

el.actionBody.addEventListener('click', async (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;

  if (btn.id === 'seatJoinBtn') {
    const seatInput = document.getElementById('seatNicknameInput');
    const chosen = seatInput ? seatInput.value.trim() : appState.playerName;
    if (!chosen) {
      showToast('请输入你的玩家昵称', 'error');
      return;
    }
    setHomeNickname(chosen);
    await runRoomAction('join', {}, `已以「${appState.playerName}」加入房间`);
  } else if (btn.id === 'leaveRoomBtn') {
    await runRoomAction('leave', {}, '已离开座位');
  } else if (btn.id === 'fillBotsBtn') {
    if (appState.isSubmitting) return;
    const s = appState.roomState;
    if (!s) return;
    const existing = new Set(s.players.map((p) => p.name));
    let idx = 1;
    appState.isSubmitting = true;
    try {
      let currentCount = s.playerCount;
      while (currentCount < 5) {
        const candidate = `玩家${idx}`;
        idx += 1;
        if (existing.has(candidate)) continue;
        existing.add(candidate);
        const res = await apiFetch(`/api/rooms/${encodeURIComponent(appState.roomId)}/join`, {
          method: 'POST',
          body: { player: candidate },
        });
        appState.roomState = res.state;
        currentCount = res.state.playerCount;
      }
      appState.latestStateSeq += 1;
      renderRoom();
      showToast('已补齐至 5 名玩家', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      appState.isSubmitting = false;
    }
  } else if (btn.id === 'startGameBtn') {
    appState.showIdentity = false;
    appState.judgeConfirmed = false;
    el.judgeModal.classList.add('hidden');
    await runRoomAction('start', {}, '游戏已开始，点击“显示我的身份”查看角色');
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
  } else if (btn.id === 'resetRoomBtn') {
    appState.showIdentity = false;
    appState.judgeConfirmed = false;
    el.judgeModal.classList.add('hidden');
    await runRoomAction('reset', {}, '房间已重置，可开始新一局');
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
  el.judgeModal.classList.remove('hidden');
  if (appState.judgeConfirmed) {
    loadJudgeView();
  } else {
    el.judgeModalWarning.classList.remove('hidden');
    el.judgeModalContent.classList.add('hidden');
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

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!el.rulesModal.classList.contains('hidden')) closeRulesModal();
    if (!el.judgeModal.classList.contains('hidden')) el.judgeModal.classList.add('hidden');
  }
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && appState.roomId && appState.autoRefresh) {
    refreshRoomState({ silent: true });
  }
});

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
  const params = new URLSearchParams(window.location.search);
  const initialRoom = params.get('room');
  if (initialRoom) {
    const hasSavedNickname = Boolean(localStorage.getItem(STORAGE_NICKNAME_KEY));
    enterRoom(initialRoom, hasSavedNickname);
  } else {
    loadRoomsList();
  }
})();
