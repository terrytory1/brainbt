import { useCallback, useEffect, useRef, useState } from 'react';
import {
  UPDATE_REQUIRED,
  generateQuestion,
  type BotSkill,
  type GameId,
  type MatchEnd,
  type MatchResume,
  type MatchRewards,
  type MatchStart,
  type RoundEnd,
  type RoundStart,
  type UserSummary,
} from '@brain/shared';
import { sfx } from './audio';
import { request, socket } from './socket';
import { vibrate } from './storage';

export type View = { name: 'home' } | { name: 'queue' } | { name: 'room'; code: string } | { name: 'match' };

export interface FloatingEmote {
  key: number;
  from: string;
  emote: number;
}

export interface MatchState {
  info: MatchStart;
  /** 혼자 하는 도전장 기록 모드면 '' */
  opponentId: string;
  round: RoundStart | null;
  /** performance.now() 기준 */
  localStart: number;
  localEnd: number;
  phase: 'waiting' | 'round' | 'roundEnd' | 'matchEnd';
  q: number;
  myScore: number;
  oppScore: number;
  combo: number;
  history: RoundEnd[];
  matchEnd: MatchEnd | null;
  rewards: MatchRewards | null;
  rematch: string[];
  opponentLeft: boolean;
  opponentConnected: boolean;
  emotes: FloatingEmote[];
}

function newMatchState(info: MatchStart): MatchState {
  return {
    info,
    opponentId: info.players.find((p) => p.id !== info.you)?.id ?? '',
    round: null,
    localStart: 0,
    localEnd: 0,
    phase: 'waiting',
    q: 0,
    myScore: 0,
    oppScore: 0,
    combo: 0,
    history: [],
    matchEnd: null,
    rewards: null,
    rematch: [],
    opponentLeft: false,
    opponentConnected: true,
    emotes: [],
  };
}

export function useGame() {
  const [connected, setConnected] = useState(socket.connected);
  const [updateRequired, setUpdateRequired] = useState(false);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [view, setViewState] = useState<View>({ name: 'home' });
  const [match, setMatchState] = useState<MatchState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [invite, setInvite] = useState<{ from: { id: string; nickname: string }; code: string } | null>(null);
  /** 친구/도전장 목록이 바뀌었다는 신호 (화면이 다시 불러온다) */
  const [socialVersion, setSocialVersion] = useState(0);
  /** 게임 중 연결이 끊겨 다시 붙는 중 */
  const [reconnecting, setReconnecting] = useState(false);

  // 이벤트 핸들러/액션에서 최신 상태를 동기적으로 읽기 위한 ref
  const viewRef = useRef(view);
  const matchRef = useRef(match);
  const userRef = useRef(user);
  const reconnectingRef = useRef(false);
  userRef.current = user;
  const setView = useCallback((v: View) => {
    viewRef.current = v;
    setViewState(v);
  }, []);
  const updateMatch = useCallback((fn: (m: MatchState | null) => MatchState | null) => {
    matchRef.current = fn(matchRef.current);
    setMatchState(matchRef.current);
  }, []);
  const goHome = useCallback(
    (message?: string) => {
      if (message) setNotice(message);
      updateMatch(() => null);
      setView({ name: 'home' });
    },
    [setView, updateMatch],
  );

  useEffect(() => {
    let emoteKey = 0;

    const onConnect = () => setConnected(true);
    const onConnectError = (err: Error) => {
      // 서버가 버전 때문에 거부하면 자동 재접속도 멈춘다
      if (err.message === UPDATE_REQUIRED) setUpdateRequired(true);
      else if (err.message === 'too_many_connections')
        setNotice('같은 네트워크에서 접속이 너무 많아요. 다른 탭을 닫고 새로고침해 주세요');
    };
    const onDisconnect = () => {
      setConnected(false);
      const v = viewRef.current.name;
      if (v === 'match' && matchRef.current?.phase !== 'matchEnd') {
        // 게임 중이면 화면을 유지하고 다시 붙기를 기다린다 (서버가 잠시 자리를 지켜 준다)
        reconnectingRef.current = true;
        setReconnecting(true);
      } else if (v !== 'home') {
        goHome('서버와 연결이 끊겼어요');
      }
    };
    const onSession = (s: { user: UserSummary; resumed: boolean }) => {
      setUser(s.user);
      if (reconnectingRef.current) {
        reconnectingRef.current = false;
        setReconnecting(false);
        if (!s.resumed) goHome('연결이 끊긴 사이 게임이 끝났어요');
      }
    };
    const onMatchStart = (info: MatchStart) => {
      const opponent = info.players.find((p) => p.id !== info.you);
      if (viewRef.current.name === 'queue' && opponent?.isBot)
        setNotice('지금은 대기 중인 상대가 없어서 봇과 대전해요');
      updateMatch(() => newMatchState(info));
      setInvite(null);
      setView({ name: 'match' });
    };
    const onResume = (r: MatchResume) => {
      const base = newMatchState(r.start);
      const localStart = r.round ? performance.now() + r.round.startsInMs : 0;
      updateMatch(() => ({
        ...base,
        round: r.round,
        localStart,
        localEnd: r.round ? localStart + r.round.durationMs : 0,
        phase: r.phase === 'done' ? 'matchEnd' : r.phase === 'between' ? 'roundEnd' : 'round',
        q: r.myQ,
        myScore: r.scores[r.start.you] ?? 0,
        oppScore: r.scores[base.opponentId] ?? 0,
        combo: r.myCombo,
        history: r.history,
        matchEnd: r.matchEnd,
      }));
      setView({ name: 'match' });
    };
    const onRoundStart = (round: RoundStart) => {
      const localStart = performance.now() + round.startsInMs;
      updateMatch(
        (m) =>
          m && {
            ...m,
            round,
            localStart,
            localEnd: localStart + round.durationMs,
            phase: 'round',
            q: 0,
            myScore: 0,
            oppScore: 0,
            combo: 0,
          },
      );
    };
    const onAnswerResult = (r: { round: number; score: number; combo: number }) =>
      updateMatch((m) => (m && m.round?.round === r.round ? { ...m, myScore: r.score, combo: r.combo } : m));
    const onScore = (u: { round: number; scores: Record<string, number> }) =>
      updateMatch((m) =>
        m && m.round?.round === u.round ? { ...m, oppScore: u.scores[m.opponentId] ?? m.oppScore } : m,
      );
    const onRoundEnd = (r: RoundEnd) => {
      sfx('roundEnd');
      updateMatch((m) => m && { ...m, phase: 'roundEnd', history: [...m.history, r] });
    };
    const onMatchEnd = (e: MatchEnd) => updateMatch((m) => m && { ...m, phase: 'matchEnd', matchEnd: e });
    const onRewards = (r: MatchRewards) => updateMatch((m) => m && { ...m, rewards: r });
    const onRematch = (s: { requested: string[] }) => updateMatch((m) => m && { ...m, rematch: s.requested });
    const onOpponentLeft = () => updateMatch((m) => m && { ...m, opponentLeft: true });
    const onOpponentConnection = (s: { connected: boolean }) =>
      updateMatch((m) => m && { ...m, opponentConnected: s.connected });
    const onEmote = (e: { from: string; emote: number }) => {
      const key = ++emoteKey;
      if (e.from !== matchRef.current?.info.you) sfx('emote');
      updateMatch((m) => m && { ...m, emotes: [...m.emotes.slice(-5), { key, ...e }] });
      setTimeout(() => updateMatch((m) => m && { ...m, emotes: m.emotes.filter((x) => x.key !== key) }), 2500);
    };
    const onInvite = (i: { from: { id: string; nickname: string }; code: string }) => {
      sfx('reward');
      setInvite(i);
    };
    const onSocialChanged = () => setSocialVersion((v) => v + 1);

    socket.on('connect', onConnect);
    socket.on('connect_error', onConnectError);
    socket.on('disconnect', onDisconnect);
    socket.on('session', onSession);
    socket.on('match:start', onMatchStart);
    socket.on('match:resume', onResume);
    socket.on('round:start', onRoundStart);
    socket.on('answer:result', onAnswerResult);
    socket.on('score:update', onScore);
    socket.on('round:end', onRoundEnd);
    socket.on('match:end', onMatchEnd);
    socket.on('match:rewards', onRewards);
    socket.on('rematch:status', onRematch);
    socket.on('opponent:left', onOpponentLeft);
    socket.on('opponent:connection', onOpponentConnection);
    socket.on('emote', onEmote);
    socket.on('invite:received', onInvite);
    socket.on('social:changed', onSocialChanged);
    return () => {
      socket.off('connect', onConnect);
      socket.off('connect_error', onConnectError);
      socket.off('disconnect', onDisconnect);
      socket.off('session', onSession);
      socket.off('match:start', onMatchStart);
      socket.off('match:resume', onResume);
      socket.off('round:start', onRoundStart);
      socket.off('answer:result', onAnswerResult);
      socket.off('score:update', onScore);
      socket.off('round:end', onRoundEnd);
      socket.off('match:end', onMatchEnd);
      socket.off('match:rewards', onRewards);
      socket.off('rematch:status', onRematch);
      socket.off('opponent:left', onOpponentLeft);
      socket.off('opponent:connection', onOpponentConnection);
      socket.off('emote', onEmote);
      socket.off('invite:received', onInvite);
      socket.off('social:changed', onSocialChanged);
    };
  }, [goHome, setView, updateMatch]);

  const nickname = () => userRef.current?.nickname ?? '';

  /** 요청 결과가 실패면 안내를 띄우고 false */
  const check = useCallback((res: { ok: boolean; error?: string }) => {
    if (!res.ok) setNotice(res.error ?? '실패했어요');
    return res.ok;
  }, []);

  const quickMatch = useCallback(async () => {
    setView({ name: 'queue' });
    if (!check(await request('queue:join', nickname()))) setView({ name: 'home' });
  }, [check, setView]);

  const createRoom = useCallback(async () => {
    const res = await request('room:create', nickname());
    if (check(res) && res.ok) setView({ name: 'room', code: res.code });
  }, [check, setView]);

  /** 연습: game 없으면 랜덤 3라운드, skill 없으면 혼자 */
  const startPractice = useCallback(
    async (game?: GameId, skill?: BotSkill) => {
      check(await request('practice:start', { game, skill }));
    },
    [check],
  );

  const joinRoom = useCallback(
    async (code: string) => check(await request('room:join', { code, nickname: nickname() })),
    [check],
  );

  const inviteFriend = useCallback(
    async (friendId: string) => {
      const res = await request('friend:invite', friendId);
      if (check(res) && res.ok) setView({ name: 'room', code: res.code });
    },
    [check, setView],
  );

  const acceptInvite = useCallback(async () => {
    const i = invite;
    setInvite(null);
    if (i) await joinRoom(i.code);
  }, [invite, joinRoom]);

  const createChallenge = useCallback(
    async (to?: string) => {
      check(await request('challenge:create', { to }));
    },
    [check],
  );

  const acceptChallenge = useCallback(
    async (id: string) => check(await request('challenge:accept', id)),
    [check],
  );

  const cancelWaiting = useCallback(() => {
    socket.emit(viewRef.current.name === 'room' ? 'room:cancel' : 'queue:leave');
    setView({ name: 'home' });
  }, [setView]);

  /** 답 제출. 즉시 피드백을 위해 로컬에서도 정답 여부를 계산해 돌려준다 (점수는 서버 기준). */
  const answer = useCallback(
    (choice: number): boolean | null => {
      const m = matchRef.current;
      if (!m?.round || m.phase !== 'round' || !socket.connected) return null;
      const now = performance.now();
      if (now < m.localStart || now > m.localEnd) return null;
      const question = generateQuestion(m.round.game, m.round.seed, m.q);
      if (choice < 0 || choice >= question.choices.length) return null;
      socket.emit('answer', { round: m.round.round, q: m.q, choice });
      updateMatch((x) => x && { ...x, q: x.q + 1 });
      const ok = choice === question.answer;
      sfx(ok ? 'correct' : 'wrong', ok ? m.combo + 1 : 0);
      vibrate(ok ? 8 : [30, 40, 30]);
      return ok;
    },
    [updateMatch],
  );

  const emote = useCallback((i: number) => socket.emit('emote', i), []);
  const requestRematch = useCallback(() => socket.emit('rematch:request'), []);
  const leaveMatch = useCallback(() => {
    socket.emit('match:leave');
    goHome();
  }, [goHome]);

  return {
    connected,
    updateRequired,
    reconnecting,
    user,
    setUser,
    view,
    match,
    notice,
    setNotice,
    clearNotice: () => setNotice(null),
    invite,
    dismissInvite: () => setInvite(null),
    socialVersion,
    quickMatch,
    createRoom,
    startPractice,
    joinRoom,
    inviteFriend,
    acceptInvite,
    createChallenge,
    acceptChallenge,
    cancelWaiting,
    answer,
    emote,
    requestRematch,
    leaveMatch,
  };
}

export type Game = ReturnType<typeof useGame>;
