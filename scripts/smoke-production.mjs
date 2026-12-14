const BASE_URL = (process.env.AVALON_BASE_URL || 'https://avalon.011203.xyz').replace(/\/+$/, '');

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

async function req(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(25000),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

async function main() {
  console.log(`Running production smoke test against ${BASE_URL} ...`);

  // 1. Static UI assets
  const home = await req('/');
  assert(home.status === 200, `GET / expected 200, got ${home.status}`);
  assert(home.text.includes('阿瓦隆服务端审判台'), 'Home HTML missing title');
  assert(home.text.includes('rulesModal'), 'Home HTML missing rulesModal');

  const css = await req('/style.css');
  assert(css.status === 200, `GET /style.css expected 200, got ${css.status}`);

  const js = await req('/app.js');
  assert(js.status === 200, `GET /app.js expected 200, got ${js.status}`);

  for (const imgName of ['merlin', 'percival', 'servant', 'assassin', 'morgana', 'mordred', 'oberon', 'minion', 'lady']) {
    const imgRes = await fetch(`${BASE_URL}/roles/${imgName}.webp`, {
      signal: AbortSignal.timeout(25000),
    });
    assert(imgRes.status === 200, `GET /roles/${imgName}.webp expected 200, got ${imgRes.status}`);
    assert(
      (imgRes.headers.get('content-type') || '').includes('image/webp'),
      `GET /roles/${imgName}.webp expected image/webp, got ${imgRes.headers.get('content-type')}`
    );
    await imgRes.arrayBuffer();
  }

  // 2. Health & Docs & 404 check
  const health = await req('/api/health');
  assert(health.status === 200 && health.json?.ok === true, 'Health check failed');
  assert(health.json.noLongConnections === true, 'Expected noLongConnections=true');
  assert(health.json.authRequired === false, 'Expected authRequired=false');
  assert(health.headers.get('access-control-allow-origin') === '*', 'Expected CORS * header');

  const docs = await req('/api/docs');
  assert(docs.status === 200 && docs.json?.ok === true, 'Docs endpoint failed');
  assert(docs.json.rulesSummary?.roles?.length === 8, 'Docs missing 8 roles metadata');
  assert(docs.json.rulesSummary?.autoRolePresets?.['5']?.goodCount === 3, 'Docs missing autoRolePresets');

  const missing = await req('/api/rooms/NOPE_ROOM_999/state');
  assert(missing.status === 404 && missing.json?.code === 'ROOM_NOT_FOUND', 'Missing room should 404');

  // 3. Create room & join 5 players
  let roomId = null;
  let roomDeleted = false;
  try {
    const created = await req('/api/rooms', {
      method: 'POST',
      body: { host: '玩家1' },
    });
    assert(created.status === 201 && created.json?.ok === true, `Create room failed: ${created.text}`);
    roomId = created.json.roomId;
    console.log(`Created room: ${roomId}`);

    for (const name of ['玩家2', '玩家3', '玩家4', '玩家5']) {
      const joined = await req(`/api/rooms/${roomId}/join`, {
        method: 'POST',
        body: { player: name },
      });
      assert(joined.status === 200 && joined.json?.ok === true, `Join ${name} failed`);
    }

    // 3b. Unique-nickname enforcement (409 DUPLICATE_PLAYER_NAME)
    for (const dup of ['玩家1', '玩家１']) {
      const dupRes = await req(`/api/rooms/${roomId}/join`, {
        method: 'POST',
        body: { player: dup },
      });
      assert(
        dupRes.status === 409 && dupRes.json?.code === 'DUPLICATE_PLAYER_NAME',
        `Duplicate "${dup}" expected 409 DUPLICATE_PLAYER_NAME, got ${dupRes.status}`
      );
    }

    // 4. Room registry check + host-only lobby kick
    await req(`/api/rooms/${roomId}/join`, {
      method: 'POST',
      body: { player: '临时占位' },
    });
    const nonHostKick = await req(`/api/rooms/${roomId}/kick`, {
      method: 'POST',
      body: { player: '玩家2', target: '临时占位' },
    });
    assert(
      nonHostKick.status === 403 && nonHostKick.json?.code === 'NOT_HOST',
      `Non-host kick expected 403 NOT_HOST, got ${nonHostKick.status}`
    );
    const kicked = await req(`/api/rooms/${roomId}/kick`, {
      method: 'POST',
      body: { player: '玩家1', target: '临时占位' },
    });
    assert(
      kicked.status === 200 && kicked.json?.state?.playerCount === 5,
      `Host kick failed: ${kicked.status} ${kicked.text}`
    );

    const roomsList = await req('/api/rooms');
    assert(roomsList.status === 200 && roomsList.json?.ok === true, 'GET /api/rooms failed');
    assert(
      roomsList.json.rooms.some((r) => r.roomId === roomId),
      `Room ${roomId} not found in /api/rooms`
    );

    // 5. Host-only start game
    const nonHostStart = await req(`/api/rooms/${roomId}/start`, {
      method: 'POST',
      body: { player: '玩家2', seed: 'prod-smoke-2026' },
    });
    assert(
      nonHostStart.status === 403 && nonHostStart.json?.code === 'NOT_HOST',
      `Non-host start expected 403 NOT_HOST, got ${nonHostStart.status}`
    );

    const started = await req(`/api/rooms/${roomId}/start`, {
      method: 'POST',
      body: { player: '玩家1', seed: 'prod-smoke-2026' },
    });
    assert(started.status === 200 && started.json?.ok === true, `Start game failed: ${started.text}`);
    let state = started.json.state;
    assert(state.phase === 'team_select', `Expected team_select, got ${state.phase}`);
    assert(state.players.every((p) => p.role === null && p.alignment === null), 'Public state leaked roles!');

    // 6. Fetch private views per player
    const privates = new Map();
    for (const p of state.players) {
      const res = await req(`/api/rooms/${roomId}/state?player=${encodeURIComponent(p.name)}`);
      assert(res.status === 200 && res.json?.ok === true, `State for ${p.name} failed`);
      const pv = res.json.state.privateView;
      assert(pv && pv.role && pv.alignment, `Missing privateView for ${p.name}`);
      privates.set(p.name, pv);
    }

    const judgeRes = await req(`/api/rooms/${roomId}/judge`);
    assert(judgeRes.status === 200 && judgeRes.json?.state?.allRoles?.length === 5, 'Judge view failed');

    const goodPlayers = [...privates.values()].filter((pv) => pv.alignment === 'good').map((pv) => pv.player);
    const merlin = [...privates.values()].find((pv) => pv.role === 'merlin').player;
    const assassin = [...privates.values()].find((pv) => pv.role === 'assassin').player;
    assert(goodPlayers.length === 3, 'Expected 3 good players in 5p game');

    // 7. Reject proposal -> verify rejectTrack === 1 and leader rotation
    const firstLeader = state.currentLeader;
    const prop1 = await req(`/api/rooms/${roomId}/propose`, {
      method: 'POST',
      body: { player: firstLeader, team: goodPlayers.slice(0, 2) },
    });
    assert(prop1.status === 200 && prop1.json.state.phase === 'team_vote', 'Propose 1 failed');

    for (let i = 0; i < state.players.length; i++) {
      const p = state.players[i];
      const voteRes = await req(`/api/rooms/${roomId}/vote`, {
        method: 'POST',
        body: { player: p.name, approve: false },
      });
      assert(voteRes.status === 200, `Vote reject failed for ${p.name}`);
      state = voteRes.json.state;
      if (i === 0) {
        assert(state.phase === 'team_vote', 'Expected team_vote while 4 players still pending');
        assert(state.proposalHistory.length === 0, 'Must not reveal proposalHistory before all vote');
        assert(state.privateView?.myTeamVote === false, 'Voter should see own locked vote');
        const otherState = await req(
          `/api/rooms/${roomId}/state?player=${encodeURIComponent(state.players[1].name)}`
        );
        assert(otherState.status === 200 && otherState.json?.state?.phase === 'team_vote', 'Other player expected team_vote');
        assert(otherState.json.state.proposalHistory.length === 0, 'Other player must not see votes before all vote');
        assert(otherState.json.state.privateView?.myTeamVote === null, 'Unvoted player should have myTeamVote === null');
      }
    }
    assert(state.phase === 'team_select', 'Expected team_select after rejection');
    assert(state.rejectTrack === 1, `Expected rejectTrack 1, got ${state.rejectTrack}`);
    assert(state.currentLeader !== firstLeader, 'Leader did not rotate after rejection');

    // 8. Complete 3 Good quests (sizes 2, 3, 2) + test Good fail rejection on Q1
    const questSizes = [2, 3, 2];
    for (let i = 0; i < questSizes.length; i++) {
      const qSize = questSizes[i];
      const team = goodPlayers.slice(0, qSize);
      const prop = await req(`/api/rooms/${roomId}/propose`, {
        method: 'POST',
        body: { player: state.currentLeader, team },
      });
      assert(prop.status === 200, `Propose Q${i + 1} failed`);

      for (const p of state.players) {
        const v = await req(`/api/rooms/${roomId}/vote`, {
          method: 'POST',
          body: { player: p.name, approve: true },
        });
        assert(v.status === 200, `Approve Q${i + 1} failed`);
        state = v.json.state;
      }
      assert(state.phase === 'quest_vote', `Expected quest_vote on Q${i + 1}`);

      if (i === 0) {
        const badAction = await req(`/api/rooms/${roomId}/quest`, {
          method: 'POST',
          body: { player: team[0], success: false },
        });
        assert(
          badAction.status === 400 && badAction.json?.code === 'GOOD_MUST_SUCCEED',
          `Expected 400 GOOD_MUST_SUCCEED, got ${badAction.status}`
        );
      }

      for (const member of team) {
        const q = await req(`/api/rooms/${roomId}/quest`, {
          method: 'POST',
          body: { player: member, success: true },
        });
        assert(q.status === 200, `Quest vote failed for ${member}`);
        state = q.json.state;
      }
    }

    // 9. Assassination -> Finished
    assert(state.phase === 'assassinate', `Expected assassinate phase, got ${state.phase}`);
    const shot = await req(`/api/rooms/${roomId}/assassinate`, {
      method: 'POST',
      body: { player: assassin, target: merlin },
    });
    assert(shot.status === 200, `Assassinate failed: ${shot.text}`);
    state = shot.json.state;
    assert(state.phase === 'finished', `Expected finished, got ${state.phase}`);
    assert(state.winner === 'evil', `Expected evil winner, got ${state.winner}`);
    assert(state.winReason === 'merlin_assassinated', `Unexpected winReason: ${state.winReason}`);
    assert(state.players.every((p) => p.role !== null), 'Finished public state should reveal roles');

    // 10. Post-game host autoStart -> Game 2 -> reset back to lobby -> host-only DELETE
    const nonHostAutoStart = await req(`/api/rooms/${roomId}/reset`, {
      method: 'POST',
      body: { player: '玩家2', autoStart: true },
    });
    assert(
      nonHostAutoStart.status === 403 && nonHostAutoStart.json?.code === 'NOT_HOST',
      `Non-host autoStart expected 403 NOT_HOST, got ${nonHostAutoStart.status}`
    );

    const game2 = await req(`/api/rooms/${roomId}/reset`, {
      method: 'POST',
      body: { player: '玩家1', autoStart: true, seed: 'prod-smoke-game2' },
    });
    assert(
      game2.status === 200 && game2.json?.state?.phase === 'team_select',
      `Host autoStart failed: ${game2.status} ${game2.text}`
    );

    const reset = await req(`/api/rooms/${roomId}/reset`, {
      method: 'POST',
      body: { player: '玩家1', autoStart: false },
    });
    assert(reset.status === 200 && reset.json.state.phase === 'lobby', 'Reset room failed');
    assert(reset.json.state.playerCount === 5, 'Reset should preserve 5 players');
    assert(reset.json.state.plannedRoles?.length === 5, 'Expected plannedRoles on 5p lobby');

    // 11. Host-only delete & verify cleanup
    const nonHostDel = await req(`/api/rooms/${roomId}?player=${encodeURIComponent('玩家2')}`, {
      method: 'DELETE',
    });
    assert(
      nonHostDel.status === 403 && nonHostDel.json?.code === 'NOT_HOST',
      `Non-host delete expected 403 NOT_HOST, got ${nonHostDel.status}`
    );

    const deleted = await req(`/api/rooms/${roomId}?player=${encodeURIComponent('玩家1')}`, {
      method: 'DELETE',
    });
    assert(deleted.status === 200 && deleted.json?.deleted === true, `Delete room failed: ${deleted.text}`);
    roomDeleted = true;

    const afterState = await req(`/api/rooms/${roomId}/state`);
    assert(afterState.status === 404 && afterState.json?.code === 'ROOM_NOT_FOUND', 'Deleted room should 404');

    const afterRooms = await req('/api/rooms');
    assert(
      afterRooms.status === 200 && Array.isArray(afterRooms.json?.rooms),
      `GET /api/rooms after delete failed: ${afterRooms.status}`
    );
    assert(
      !afterRooms.json.rooms.some((r) => r.roomId === roomId),
      `Deleted room ${roomId} should not remain in /api/rooms`
    );

    // 12. Password-protected room auth & zero plaintext leak check
    let pwRoomId = null;
    let pwRoomDeleted = false;
    const secretPw = 'pw#测试2026';
    const pwHeaders = {
      'X-Room-Password': encodeURIComponent(secretPw),
      'X-Room-Password-Encoded': '1',
    };
    try {
      const pwCreated = await req('/api/rooms', {
        method: 'POST',
        body: { host: '房主A', password: secretPw },
      });
      assert(
        pwCreated.status === 201 && pwCreated.json?.state?.hasPassword === true,
        `Create password room failed: ${pwCreated.text}`
      );
      assert(!pwCreated.text.includes(secretPw), 'Password room create response leaked password!');
      pwRoomId = pwCreated.json.roomId;

      const unauthState = await req(`/api/rooms/${pwRoomId}/state`);
      assert(
        unauthState.status === 403 && unauthState.json?.code === 'ROOM_PASSWORD_REQUIRED',
        `Expected 403 ROOM_PASSWORD_REQUIRED, got ${unauthState.status}`
      );

      const wrongState = await req(`/api/rooms/${pwRoomId}/state`, {
        headers: { 'X-Room-Password': 'wrong-pw' },
      });
      assert(
        wrongState.status === 403 && wrongState.json?.code === 'INVALID_PASSWORD',
        `Expected 403 INVALID_PASSWORD, got ${wrongState.status}`
      );

      const validState = await req(`/api/rooms/${pwRoomId}/state`, { headers: pwHeaders });
      assert(validState.status === 200 && validState.json?.state?.hasPassword === true, 'Valid password state failed');

      const pwDel = await req(`/api/rooms/${pwRoomId}?player=${encodeURIComponent('房主A')}`, {
        method: 'DELETE',
        headers: pwHeaders,
      });
      assert(pwDel.status === 200 && pwDel.json?.deleted === true, `Delete password room failed: ${pwDel.text}`);
      pwRoomDeleted = true;
    } finally {
      if (pwRoomId && !pwRoomDeleted) {
        await req(`/api/rooms/${pwRoomId}?player=${encodeURIComponent('房主A')}`, {
          method: 'DELETE',
          headers: pwHeaders,
        }).catch(() => undefined);
      }
    }

    console.log('ALL PRODUCTION SMOKE CHECKS PASSED!');
  } finally {
    if (roomId && !roomDeleted) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const delRes = await req(`/api/rooms/${roomId}?player=${encodeURIComponent('玩家1')}`, {
            method: 'DELETE',
          });
          if (delRes.status === 200 || delRes.status === 404) {
            roomDeleted = true;
            break;
          }
          if (attempt === 2) {
            console.warn(`Cleanup DELETE /api/rooms/${roomId} returned HTTP ${delRes.status}`);
          }
        } catch (err) {
          if (attempt === 2) {
            console.warn(`Cleanup DELETE /api/rooms/${roomId} failed:`, err);
          }
        }
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
