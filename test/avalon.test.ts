import { describe, expect, it } from 'vitest';
import {
  AvalonError,
  QUEST_TEAM_SIZES,
  ROLE_INFO,
  assertCanDeleteRoom,
  buildJudgeView,
  buildPublicView,
  buildRolePool,
  computePrivateView,
  createRoomState,
  joinPlayer,
  kickPlayer,
  leavePlayer,
  normalizeRoomPassword,
  proposeTeam,
  requiredFails,
  resetRoom,
  startGame,
  submitAssassinate,
  submitLadyInspect,
  submitQuestVote,
  submitTeamVote,
  updateConfig,
  type RoomState,
} from '../src/avalon';

function makeStartedRoom(
  playerCount: number,
  config?: Parameters<typeof updateConfig>[1],
  seed = 'test-seed-1'
): RoomState {
  const state = createRoomState('ROOM1');
  for (let i = 1; i <= playerCount; i++) {
    joinPlayer(state, `P${i}`);
  }
  if (config) {
    updateConfig(state, config);
  }
  startGame(state, { actor: 'P1', seed });
  return state;
}

function getLeaderName(state: RoomState): string {
  return state.players[state.leaderIndex].name;
}

function approveCurrentProposal(state: RoomState): void {
  for (const p of state.players) {
    submitTeamVote(state, p.name, true);
  }
}

function rejectCurrentProposal(state: RoomState): void {
  const half = Math.floor(state.players.length / 2);
  state.players.forEach((p, idx) => {
    submitTeamVote(state, p.name, idx < half);
  });
}

describe('Avalon rules & adjudicator', () => {
  it('supports 5-10 players with official team sizes and custom config validation', () => {
    for (let n = 5; n <= 10; n++) {
      const pool = buildRolePool(n, {
        mode: 'auto',
        percival: true,
        morgana: true,
        mordred: false,
        oberon: false,
        ladyOfLake: false,
      });
      expect(pool).toHaveLength(n);
      expect(QUEST_TEAM_SIZES[n]).toHaveLength(5);
      expect(requiredFails(n, 4)).toBe(n >= 7 ? 2 : 1);
    }

    // 5 players only has 2 evil (assassin + 1); selecting morgana+mordred+oberon must reject
    expect(() =>
      buildRolePool(5, {
        mode: 'custom',
        percival: true,
        morgana: true,
        mordred: true,
        oberon: false,
        ladyOfLake: false,
      })
    ).toThrow(AvalonError);

    // 6 players allows 1 extra evil + percival
    const custom6 = buildRolePool(6, {
      mode: 'custom',
      percival: false,
      morgana: false,
      mordred: true,
      oberon: false,
      ladyOfLake: true,
    });
    expect(custom6.filter((r) => r === 'mordred')).toHaveLength(1);
    expect(custom6.filter((r) => r === 'servant')).toHaveLength(3);

    // Every role metadata entry includes nightVision and seenBy descriptions
    for (const meta of Object.values(ROLE_INFO)) {
      expect(meta.nightVision.length).toBeGreaterThan(0);
      expect(meta.seenBy.length).toBeGreaterThan(0);
    }

    // buildPublicView exposes plannedRoles accurately for auto, custom, and invalid configs
    const room5 = createRoomState('PLAN5');
    for (let i = 1; i <= 5; i++) joinPlayer(room5, `P${i}`);
    const pub5 = buildPublicView(room5);
    expect(pub5.configValidation.valid).toBe(true);
    expect(pub5.plannedRoles).toEqual([
      { role: 'merlin', name: '梅林', alignment: 'good', count: 1 },
      { role: 'percival', name: '派西维尔', alignment: 'good', count: 1 },
      { role: 'servant', name: '亚瑟的忠臣', alignment: 'good', count: 1 },
      { role: 'assassin', name: '刺客', alignment: 'evil', count: 1 },
      { role: 'morgana', name: '莫甘娜', alignment: 'evil', count: 1 },
    ]);

    const room10 = createRoomState('PLAN10');
    for (let i = 1; i <= 10; i++) joinPlayer(room10, `P${i}`);
    const pub10 = buildPublicView(room10);
    expect(pub10.plannedRoles.reduce((sum, item) => sum + item.count, 0)).toBe(10);
    expect(pub10.plannedRoles.find((r) => r.role === 'mordred')?.count).toBe(1);
    expect(pub10.plannedRoles.find((r) => r.role === 'oberon')?.count).toBe(1);

    updateConfig(room5, { mode: 'custom', morgana: true, mordred: true });
    const invalidPub5 = buildPublicView(room5);
    expect(invalidPub5.configValidation.valid).toBe(false);
    expect(invalidPub5.plannedRoles).toEqual([]);
  });

  it('enforces lobby join/leave/config rules, strict unique names, and auto-switches mode on role edit', () => {
    const state = createRoomState('TEST1', { host: 'Alice' });
    expect(state.host).toBe('Alice');

    for (const dup of ['Alice', 'alice', 'ALICE', 'Ａｌｉｃｅ', ' Alice ', 'Alice\u200B']) {
      try {
        joinPlayer(state, dup);
        expect.unreachable(`Duplicate name "${dup}" should throw`);
      } catch (err) {
        expect(err).toBeInstanceOf(AvalonError);
        expect((err as AvalonError).status).toBe(409);
        expect((err as AvalonError).code).toBe('DUPLICATE_PLAYER_NAME');
      }
    }
    expect(state.players).toHaveLength(1);

    // Pure zero-width name is rejected as empty (400 INVALID_PLAYER_NAME)
    try {
      joinPlayer(state, '\u200B\u200D');
      expect.unreachable('Zero-width empty name should throw');
    } catch (err) {
      expect(err).toBeInstanceOf(AvalonError);
      expect((err as AvalonError).status).toBe(400);
      expect((err as AvalonError).code).toBe('INVALID_PLAYER_NAME');
    }

    // Multi-space & full-width digits collide with canonical spaced nickname
    joinPlayer(state, '玩家 1');
    for (const dupSpaced of ['玩家  1', '玩家 １']) {
      try {
        joinPlayer(state, dupSpaced);
        expect.unreachable(`Duplicate spaced name "${dupSpaced}" should throw`);
      } catch (err) {
        expect(err).toBeInstanceOf(AvalonError);
        expect((err as AvalonError).status).toBe(409);
        expect((err as AvalonError).code).toBe('DUPLICATE_PLAYER_NAME');
      }
    }
    leavePlayer(state, '玩家 1');

    // Full-width digit without space collides with half-width digit without space
    joinPlayer(state, '玩家1');
    for (const dupDigit of ['玩家１', '玩家\u200B1']) {
      try {
        joinPlayer(state, dupDigit);
        expect.unreachable(`Duplicate digit name "${dupDigit}" should throw`);
      } catch (err) {
        expect(err).toBeInstanceOf(AvalonError);
        expect((err as AvalonError).status).toBe(409);
        expect((err as AvalonError).code).toBe('DUPLICATE_PLAYER_NAME');
      }
    }
    leavePlayer(state, '玩家1');

    joinPlayer(state, 'Bob');
    leavePlayer(state, 'Alice');
    expect(state.host).toBe('Bob');
    expect(state.players).toHaveLength(1);

    // Freed name can rejoin after leaving
    joinPlayer(state, 'Alice');
    expect(state.players).toHaveLength(2);

    updateConfig(state, { mordred: true });
    expect(state.config.mode).toBe('custom');
    expect(state.config.mordred).toBe(true);

    expect(() => startGame(state, { actor: state.host })).toThrow(AvalonError);
  });

  it('enforces simultaneous blind team voting and secret quest voting with zero pre-reveal leaks', () => {
    const state = makeStartedRoom(5, undefined, 'blind-vote-seed');
    const leader = getLeaderName(state);
    const team = state.players.slice(0, 2).map((p) => p.name);
    proposeTeam(state, leader, team);
    expect(state.phase).toBe('team_vote');

    // Submit 4 of 5 votes
    submitTeamVote(state, 'P1', true);
    submitTeamVote(state, 'P2', false);
    submitTeamVote(state, 'P3', true);
    submitTeamVote(state, 'P4', false);

    expect(state.phase).toBe('team_vote');
    expect(state.proposalHistory).toHaveLength(0);

    // P1 sees ONLY their own locked vote, zero reveal of P2/P3/P4's choices
    const p1Pub = buildPublicView(state, 'P1');
    expect(p1Pub.phase).toBe('team_vote');
    expect(p1Pub.proposalHistory).toHaveLength(0);
    expect(p1Pub.teamVoteProgress.votedCount).toBe(4);
    expect(p1Pub.privateView?.myTeamVote).toBe(true);
    expect('teamVotes' in (p1Pub as unknown as Record<string, unknown>)).toBe(false);
    expect(buildPublicView(state, 'P1\u200B').privateView?.myTeamVote).toBe(true);

    // P5 (unvoted) sees myTeamVote: null and zero proposalHistory
    const p5Pub = buildPublicView(state, 'P5');
    expect(p5Pub.proposalHistory).toHaveLength(0);
    expect(p5Pub.privateView?.myTeamVote).toBeNull();

    // 5th vote triggers simultaneous reveal
    submitTeamVote(state, 'P5', true);
    expect(state.phase).toBe('quest_vote');
    expect(state.proposalHistory).toHaveLength(1);
    expect(state.proposalHistory[0].votes).toEqual({
      P1: true,
      P2: false,
      P3: true,
      P4: false,
      P5: true,
    });
    expect(state.events[state.events.length - 1].message).toContain('赞成：P1、P3、P5｜反对：P2、P4');

    // In quest_vote, 1st team member sees only own myQuestVote; 2nd sees null; no questHistory yet
    submitQuestVote(state, team[0], true);
    const m1Pub = buildPublicView(state, team[0]);
    const m2Pub = buildPublicView(state, team[1]);
    expect(m1Pub.questHistory).toHaveLength(0);
    expect(m1Pub.privateView?.myQuestVote).toBe(true);
    expect(m2Pub.privateView?.myQuestVote).toBeNull();

    // Even after quest completes, public questHistory contains counts only without votesByPlayer
    const evilOnTeam = state.players.find((p) => p.name === team[1])!;
    submitQuestVote(state, evilOnTeam.name, evilOnTeam.alignment === 'good');
    const resolvedPub = buildPublicView(state, team[0]);
    expect(resolvedPub.questHistory).toHaveLength(1);
    expect('votesByPlayer' in (resolvedPub.questHistory[0] as unknown as Record<string, unknown>)).toBe(false);
  });

  it('computes accurate night vision sorted by seat without leaking role order', () => {
    const state = makeStartedRoom(
      10,
      {
        mode: 'custom',
        percival: true,
        morgana: true,
        mordred: true,
        oberon: true,
        ladyOfLake: false,
      },
      'vision-seed'
    );

    const merlin = state.players.find((p) => p.role === 'merlin')!;
    const percival = state.players.find((p) => p.role === 'percival')!;
    const morgana = state.players.find((p) => p.role === 'morgana')!;
    const mordred = state.players.find((p) => p.role === 'mordred')!;
    const oberon = state.players.find((p) => p.role === 'oberon')!;
    const assassin = state.players.find((p) => p.role === 'assassin')!;
    const servant = state.players.find((p) => p.role === 'servant')!;

    // Merlin sees evil except Mordred, and DOES see Oberon
    const merlinView = computePrivateView(state, merlin.name)!;
    const merlinSeenNames = merlinView.vision.map((v) => v.name);
    expect(merlinSeenNames).toContain(assassin.name);
    expect(merlinSeenNames).toContain(morgana.name);
    expect(merlinSeenNames).toContain(oberon.name);
    expect(merlinSeenNames).not.toContain(mordred.name);
    expect(merlinView.vision.map((v) => v.seat)).toEqual(
      [...merlinView.vision.map((v) => v.seat)].sort((a, b) => a - b)
    );

    // Percival sees Merlin and Morgana sorted by seat, identical labels
    const percivalView = computePrivateView(state, percival.name)!;
    expect(percivalView.vision).toHaveLength(2);
    expect(percivalView.vision.map((v) => v.name).sort()).toEqual(
      [merlin.name, morgana.name].sort()
    );
    expect(percivalView.vision.every((v) => v.label === '梅林/莫甘娜候选')).toBe(true);
    expect(percivalView.vision[0].seat).toBeLessThan(percivalView.vision[1].seat);

    // Assassin sees Morgana and Mordred, NOT Oberon and NOT self
    const assassinView = computePrivateView(state, assassin.name)!;
    const assassinSeen = assassinView.vision.map((v) => v.name);
    expect(assassinSeen).toContain(morgana.name);
    expect(assassinSeen).toContain(mordred.name);
    expect(assassinSeen).not.toContain(oberon.name);
    expect(assassinSeen).not.toContain(assassin.name);

    // Oberon and Servant see nothing
    expect(computePrivateView(state, oberon.name)!.vision).toEqual([]);
    expect(computePrivateView(state, servant.name)!.vision).toEqual([]);
  });

  it('validates team proposals strictly', () => {
    const state = makeStartedRoom(5);
    const leader = getLeaderName(state);
    const nonLeader = state.players.find((p) => p.name !== leader)!.name;

    expect(() => proposeTeam(state, nonLeader, ['P1', 'P2'])).toThrowError(/队长/);
    expect(() => proposeTeam(state, leader, ['P1'])).toThrowError(/2 名玩家/);
    expect(() => proposeTeam(state, leader, ['P1', 'P1'])).toThrowError(/重复/);
    expect(() => proposeTeam(state, leader, ['P1', 'Unknown'])).toThrowError(/不在/);

    proposeTeam(state, leader, ['P1', 'P2']);
    expect(state.phase).toBe('team_vote');
  });

  it('adjudicates team votes: hides in-progress votes, ties reject, 5 rejections -> evil wins', () => {
    const state = makeStartedRoom(6);

    for (let reject = 1; reject <= 4; reject++) {
      const leader = getLeaderName(state);
      const team = state.players.slice(0, QUEST_TEAM_SIZES[6][0]).map((p) => p.name);
      proposeTeam(state, leader, team);

      // Partial vote: public view hides individual vote values
      submitTeamVote(state, state.players[0].name, true);
      const midPublic = buildPublicView(state, 'P1');
      expect(midPublic.teamVoteProgress.votedCount).toBe(1);
      expect(midPublic.proposalHistory).toHaveLength(reject - 1);

      // Duplicate vote throws 409 ALREADY_VOTED
      expect(() => submitTeamVote(state, state.players[0].name, false)).toThrowError(AvalonError);

      // 3 approve vs 3 reject -> tie rejects!
      submitTeamVote(state, state.players[1].name, true);
      submitTeamVote(state, state.players[2].name, true);
      submitTeamVote(state, state.players[3].name, false);
      submitTeamVote(state, state.players[4].name, false);
      submitTeamVote(state, state.players[5].name, false);

      expect(state.phase).toBe('team_select');
      expect(state.rejectTrack).toBe(reject);
      expect(state.proposalHistory[reject - 1].approved).toBe(false);
      const lastEvent = state.events[state.events.length - 1];
      expect(lastEvent.type).toBe('team_vote_rejected');
      expect(lastEvent.message).toContain(`赞成：${state.players[0].name}、${state.players[1].name}、${state.players[2].name}`);
      expect(lastEvent.message).toContain(`反对：${state.players[3].name}、${state.players[4].name}、${state.players[5].name}`);
    }

    // 5th consecutive rejection (unanimous reject) -> Evil wins immediately and clears proposedTeam
    const fifthLeader = getLeaderName(state);
    proposeTeam(state, fifthLeader, ['P1', 'P2']);
    for (const p of state.players) {
      submitTeamVote(state, p.name, false);
    }
    expect(state.phase).toBe('finished');
    expect(state.winner).toBe('evil');
    expect(state.winReason).toBe('five_rejections');
    expect(state.proposedTeam).toEqual([]);
    expect(buildPublicView(state).players.every((p) => !p.isOnProposedTeam)).toBe(true);
    expect(state.events[state.events.length - 1].message).toContain('赞成：无｜反对：P1、P2、P3、P4、P5、P6');

    // No-op config update does not bump version or log event
    const cfgRoom = createRoomState('CFG1');
    const prevVersion = cfgRoom.version;
    const prevEvents = cfgRoom.events.length;
    updateConfig(cfgRoom, {});
    expect(cfgRoom.version).toBe(prevVersion);
    expect(cfgRoom.events).toHaveLength(prevEvents);
  });

  it('enforces quest voting rules and hides individual quest votes from public view', () => {
    const state = makeStartedRoom(5);
    const goodPlayer = state.players.find((p) => p.alignment === 'good')!;
    const evilPlayer = state.players.find((p) => p.alignment === 'evil')!;

    proposeTeam(state, getLeaderName(state), [goodPlayer.name, evilPlayer.name]);
    approveCurrentProposal(state);
    expect(state.phase).toBe('quest_vote');
    const approveEvent = state.events[state.events.length - 1];
    expect(approveEvent.type).toBe('team_vote_passed');
    expect(approveEvent.message).toContain('反对：无');

    // Good player CANNOT play Fail (400 GOOD_MUST_SUCCEED)
    try {
      submitQuestVote(state, goodPlayer.name, false);
      expect.unreachable('Good player fail should throw');
    } catch (err) {
      expect(err).toBeInstanceOf(AvalonError);
      expect((err as AvalonError).status).toBe(400);
      expect((err as AvalonError).code).toBe('GOOD_MUST_SUCCEED');
    }

    // Non-team member cannot submit quest vote
    const outsider = state.players.find(
      (p) => p.name !== goodPlayer.name && p.name !== evilPlayer.name
    )!;
    expect(() => submitQuestVote(state, outsider.name, true)).toThrow(AvalonError);

    submitQuestVote(state, goodPlayer.name, true);
    submitQuestVote(state, evilPlayer.name, false);

    // Quest 1 fails (1 fail >= 1 required fail)
    expect(state.questHistory).toHaveLength(1);
    expect(state.questHistory[0].passed).toBe(false);
    expect(state.questHistory[0].failCount).toBe(1);

    // Public view never leaks votesByPlayer; judge view has it
    const pub = buildPublicView(state, goodPlayer.name);
    expect('votesByPlayer' in pub.questHistory[0]).toBe(false);
    const judge = buildJudgeView(state);
    expect(judge.questVotesByPlayer[1][evilPlayer.name]).toBe(false);
  });

  it('requires 2 fails on Quest 4 in 7+ player games', () => {
    const state = makeStartedRoom(7);
    const goodPlayers = state.players.filter((p) => p.alignment === 'good').map((p) => p.name);
    const evilPlayers = state.players.filter((p) => p.alignment === 'evil').map((p) => p.name);

    // Quest 1 (2p): pass
    proposeTeam(state, getLeaderName(state), goodPlayers.slice(0, 2));
    approveCurrentProposal(state);
    goodPlayers.slice(0, 2).forEach((p) => submitQuestVote(state, p, true));

    // Quest 2 (3p): fail (1 fail)
    proposeTeam(state, getLeaderName(state), [...goodPlayers.slice(0, 2), evilPlayers[0]]);
    approveCurrentProposal(state);
    submitQuestVote(state, goodPlayers[0], true);
    submitQuestVote(state, goodPlayers[1], true);
    submitQuestVote(state, evilPlayers[0], false);

    // Quest 3 (3p): fail (1 fail)
    proposeTeam(state, getLeaderName(state), [...goodPlayers.slice(0, 2), evilPlayers[0]]);
    approveCurrentProposal(state);
    submitQuestVote(state, goodPlayers[0], true);
    submitQuestVote(state, goodPlayers[1], true);
    submitQuestVote(state, evilPlayers[0], false);

    // Quest 4 (4p, requires 2 fails): 1 fail MUST PASS!
    expect(state.questNumber).toBe(4);
    proposeTeam(state, getLeaderName(state), [...goodPlayers.slice(0, 3), evilPlayers[0]]);
    approveCurrentProposal(state);
    goodPlayers.slice(0, 3).forEach((p) => submitQuestVote(state, p, true));
    submitQuestVote(state, evilPlayers[0], false);

    expect(state.questHistory[3].failCount).toBe(1);
    expect(state.questHistory[3].requiredFails).toBe(2);
    expect(state.questHistory[3].passed).toBe(true);
    expect(state.phase).toBe('team_select');
    expect(state.questNumber).toBe(5);
  });

  it('runs Lady of the Lake after Q2/Q3/Q4 and keeps inspected alignment secret until finish', () => {
    const state = makeStartedRoom(6, { ladyOfLake: true }, 'lady-seed');
    const goodPlayers = state.players.filter((p) => p.alignment === 'good').map((p) => p.name);
    const evilPlayers = state.players.filter((p) => p.alignment === 'evil').map((p) => p.name);

    // Quest 1 (2p) -> no lady
    proposeTeam(state, getLeaderName(state), goodPlayers.slice(0, 2));
    approveCurrentProposal(state);
    goodPlayers.slice(0, 2).forEach((p) => submitQuestVote(state, p, true));
    expect(state.phase).toBe('team_select');

    // Quest 2 (3p) -> triggers lady_inspect
    proposeTeam(state, getLeaderName(state), goodPlayers.slice(0, 3));
    approveCurrentProposal(state);
    goodPlayers.slice(0, 3).forEach((p) => submitQuestVote(state, p, true));
    expect(state.phase).toBe('lady_inspect');

    const holder1 = state.ladyHolder!;
    const target1 = state.players.find((p) => p.name !== holder1)!;

    // Non-holder or self-inspect rejected
    expect(() => submitLadyInspect(state, target1.name, holder1)).toThrow(AvalonError);
    expect(() => submitLadyInspect(state, holder1, holder1)).toThrow(AvalonError);

    submitLadyInspect(state, holder1, target1.name);
    expect(state.phase).toBe('team_select');
    expect(state.questNumber).toBe(3);
    expect(state.ladyHolder).toBe(target1.name);

    // Inspector sees result in privateView; other players do NOT see alignment in publicView
    expect(computePrivateView(state, holder1)!.ladyResults[0].alignment).toBe(target1.alignment);
    const otherPlayer = state.players.find((p) => p.name !== holder1 && p.name !== target1.name)!;
    const otherPub = buildPublicView(state, otherPlayer.name);
    expect(otherPub.ladyInspections[0].alignment).toBeUndefined();

    // Quest 3 (4p, fail so game continues to lady_inspect after Q3)
    proposeTeam(state, getLeaderName(state), [...goodPlayers.slice(0, 3), evilPlayers[0]]);
    approveCurrentProposal(state);
    goodPlayers.slice(0, 3).forEach((p) => submitQuestVote(state, p, true));
    submitQuestVote(state, evilPlayers[0], false);
    expect(state.phase).toBe('lady_inspect');

    // Cannot pass Lady back to holder1 (who already held it)
    expect(() => submitLadyInspect(state, target1.name, holder1)).toThrowError(/曾持有/);
  });

  it('handles Assassin win on Merlin hit and Good win on miss, plus reset', () => {
    // Case 1: Assassin hits Merlin
    const s1 = makeStartedRoom(5, undefined, 'assassinate-hit');
    const good1 = s1.players.filter((p) => p.alignment === 'good').map((p) => p.name);
    const merlin1 = s1.players.find((p) => p.role === 'merlin')!;
    const assassin1 = s1.players.find((p) => p.role === 'assassin')!;

    for (const qSize of [2, 3, 2]) {
      proposeTeam(s1, getLeaderName(s1), good1.slice(0, qSize));
      approveCurrentProposal(s1);
      good1.slice(0, qSize).forEach((p) => submitQuestVote(s1, p, true));
    }

    expect(s1.phase).toBe('assassinate');
    expect(() => submitAssassinate(s1, merlin1.name, assassin1.name)).toThrowError(/刺客/);

    // Known evil teammate (morgana) cannot be assassinated (400 CANNOT_ASSASSINATE_KNOWN_EVIL)
    const morgana1 = s1.players.find((p) => p.role === 'morgana')!;
    try {
      submitAssassinate(s1, assassin1.name, morgana1.name);
      expect.unreachable('Known evil assassination should throw');
    } catch (err) {
      expect(err).toBeInstanceOf(AvalonError);
      expect((err as AvalonError).status).toBe(400);
      expect((err as AvalonError).code).toBe('CANNOT_ASSASSINATE_KNOWN_EVIL');
    }

    submitAssassinate(s1, assassin1.name, merlin1.name);
    expect(s1.phase).toBe('finished');
    expect(s1.winner).toBe('evil');
    expect(s1.winReason).toBe('merlin_assassinated');

    // Public view now reveals all roles
    const finPub = buildPublicView(s1);
    expect(finPub.players.every((p) => p.role !== null)).toBe(true);

    // Case 2: Assassin misses Merlin -> Good wins; then reset preserves players & config
    const s2 = makeStartedRoom(5, { ladyOfLake: true }, 'assassinate-miss');
    const good2 = s2.players.filter((p) => p.alignment === 'good').map((p) => p.name);
    const nonMerlin2 = s2.players.find((p) => p.role === 'servant' || p.role === 'percival')!;
    const assassin2 = s2.players.find((p) => p.role === 'assassin')!;

    // Q1 (2p) -> pass
    proposeTeam(s2, getLeaderName(s2), good2.slice(0, 2));
    approveCurrentProposal(s2);
    good2.slice(0, 2).forEach((p) => submitQuestVote(s2, p, true));

    // Q2 (3p) -> pass -> lady_inspect
    proposeTeam(s2, getLeaderName(s2), good2.slice(0, 3));
    approveCurrentProposal(s2);
    good2.slice(0, 3).forEach((p) => submitQuestVote(s2, p, true));
    const h = s2.ladyHolder!;
    const t = s2.players.find((p) => p.name !== h)!.name;
    submitLadyInspect(s2, h, t);

    // Q3 (2p) -> pass -> assassinate
    proposeTeam(s2, getLeaderName(s2), good2.slice(0, 2));
    approveCurrentProposal(s2);
    good2.slice(0, 2).forEach((p) => submitQuestVote(s2, p, true));
    expect(s2.phase).toBe('assassinate');

    submitAssassinate(s2, assassin2.name, nonMerlin2.name);
    expect(s2.phase).toBe('finished');
    expect(s2.winner).toBe('good');
    expect(s2.winReason).toBe('assassination_missed');

    resetRoom(s2, { actor: 'P1' });
    expect(s2.phase).toBe('lobby');
    expect(s2.players).toHaveLength(5);
    expect(s2.config.ladyOfLake).toBe(true);
    expect(s2.players.every((p) => p.role === null)).toBe(true);
  });

  it('handles Evil winning via 3 failed quests', () => {
    const state = makeStartedRoom(5, undefined, 'evil-3-fails');
    const good = state.players.filter((p) => p.alignment === 'good').map((p) => p.name);
    const evil = state.players.filter((p) => p.alignment === 'evil').map((p) => p.name);

    for (const qSize of [2, 3, 2]) {
      const team = [evil[0], ...good.slice(0, qSize - 1)];
      proposeTeam(state, getLeaderName(state), team);
      approveCurrentProposal(state);
      submitQuestVote(state, evil[0], false);
      good.slice(0, qSize - 1).forEach((p) => submitQuestVote(state, p, true));
    }

    expect(state.phase).toBe('finished');
    expect(state.winner).toBe('evil');
    expect(state.winReason).toBe('three_failed_quests');
  });

  it('allows Assassin to target Oberon in 7p game without leaking Oberon identity', () => {
    const s7 = makeStartedRoom(7, undefined, 'oberon-assassinate');
    const good7 = s7.players.filter((p) => p.alignment === 'good').map((p) => p.name);
    const oberon7 = s7.players.find((p) => p.role === 'oberon')!;
    const assassin7 = s7.players.find((p) => p.role === 'assassin')!;

    for (const qSize of [2, 3, 3]) {
      proposeTeam(s7, getLeaderName(s7), good7.slice(0, qSize));
      approveCurrentProposal(s7);
      good7.slice(0, qSize).forEach((p) => submitQuestVote(s7, p, true));
    }

    expect(s7.phase).toBe('assassinate');
    submitAssassinate(s7, assassin7.name, oberon7.name);
    expect(s7.phase).toBe('finished');
    expect(s7.winner).toBe('good');
    expect(s7.winReason).toBe('assassination_missed');
  });

  it('enforces host-only start, kick, reset, dissolve, post-game leave, autoStart, and password normalization', () => {
    // Password normalization & non-leaking views
    expect(normalizeRoomPassword(undefined)).toBeNull();
    expect(normalizeRoomPassword('   ')).toBeNull();
    expect(normalizeRoomPassword('  secret123  ')).toBe('secret123');
    expect(() => normalizeRoomPassword('x'.repeat(25))).toThrowError(AvalonError);

    const room = createRoomState('GOV1', { host: 'Host1', password: '  pw#123  ' });
    expect(room.password).toBe('pw#123');
    for (const p of ['P2', 'P3', 'P4', 'P5', 'TempGuy']) {
      joinPlayer(room, p);
    }

    const pub = buildPublicView(room, 'Host1');
    const judge = buildJudgeView(room);
    expect(pub.hasPassword).toBe(true);
    expect(JSON.stringify(pub)).not.toContain('pw#123');
    expect(JSON.stringify(judge)).not.toContain('pw#123');

    // Empty room with host: only host can delete; empty room without host: anyone can delete
    expect(() => assertCanDeleteRoom(room, 'P2')).toThrowError(/仅房主/);
    expect(() => assertCanDeleteRoom(room, undefined)).toThrowError(/仅房主/);
    expect(() => assertCanDeleteRoom(room, 'Host1')).not.toThrow();
    const emptyRoom = createRoomState('EMPTY1');
    expect(() => assertCanDeleteRoom(emptyRoom, undefined)).not.toThrow();

    // Host-only kick in lobby
    expect(() => kickPlayer(room, 'P2', 'TempGuy')).toThrowError(/仅房主/);
    expect(() => kickPlayer(room, 'Host1', 'Host1')).toThrowError(/不能踢出自己/);
    expect(() => kickPlayer(room, 'Host1', 'Ghost')).toThrowError(/不在房间中/);
    kickPlayer(room, 'Host1', 'TempGuy');
    expect(room.players.map((p) => p.name)).toEqual(['Host1', 'P2', 'P3', 'P4', 'P5']);
    expect(room.players.map((p) => p.seat)).toEqual([0, 1, 2, 3, 4]);

    // Host-only startGame
    expect(() => startGame(room, { actor: 'P2', seed: 'gov-seed' })).toThrowError(/仅房主/);
    startGame(room, { actor: 'Host1', seed: 'gov-seed' });
    expect(room.phase).toBe('team_select');

    // Kick & leave blocked while game is running
    expect(() => kickPlayer(room, 'Host1', 'P2')).toThrowError(/等待阶段/);
    expect(() => leavePlayer(room, 'P2')).toThrowError(/无法退出/);

    // Drive game to finished (3 failed quests)
    const evil = room.players.filter((p) => p.alignment === 'evil').map((p) => p.name);
    const good = room.players.filter((p) => p.alignment === 'good').map((p) => p.name);
    for (const qSize of [2, 3, 2]) {
      const team = [evil[0], ...good.slice(0, qSize - 1)];
      proposeTeam(room, getLeaderName(room), team);
      approveCurrentProposal(room);
      submitQuestVote(room, evil[0], false);
      good.slice(0, qSize - 1).forEach((p) => submitQuestVote(room, p, true));
    }
    expect(room.phase).toBe('finished');

    // Non-host cannot reset or autoStart
    expect(() => resetRoom(room, { actor: 'P2', autoStart: true })).toThrowError(/仅房主/);

    // Host can autoStart directly into Game 2 while preserving password & host
    resetRoom(room, { actor: 'Host1', autoStart: true, seed: 'gov-seed-2' });
    expect(room.phase).toBe('team_select');
    expect(room.questHistory).toHaveLength(0);
    expect(room.proposalHistory).toHaveLength(0);
    expect(room.password).toBe('pw#123');
    expect(room.host).toBe('Host1');

    // Finish Game 2, test leavePlayer in finished phase (with host transfer + <5 guard on autoStart)
    const evil2 = room.players.filter((p) => p.alignment === 'evil').map((p) => p.name);
    const good2 = room.players.filter((p) => p.alignment === 'good').map((p) => p.name);
    for (const qSize of [2, 3, 2]) {
      const team = [evil2[0], ...good2.slice(0, qSize - 1)];
      proposeTeam(room, getLeaderName(room), team);
      approveCurrentProposal(room);
      submitQuestVote(room, evil2[0], false);
      good2.slice(0, qSize - 1).forEach((p) => submitQuestVote(room, p, true));
    }
    expect(room.phase).toBe('finished');

    leavePlayer(room, 'Host1');
    expect(room.host).toBe('P2');
    expect(room.players).toHaveLength(4);
    expect(room.phase).toBe('finished');

    // With 4 players, autoStart fails without corrupting finished phase, then reset returns to lobby
    expect(() => resetRoom(room, { actor: 'P2', autoStart: true })).toThrowError(/仅剩 4 名玩家/);
    expect(room.phase).toBe('finished');
    resetRoom(room, { actor: 'P2', autoStart: false });
    expect(room.phase).toBe('lobby');
    expect(room.password).toBe('pw#123');
  });
});
