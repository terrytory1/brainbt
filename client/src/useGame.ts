import { useCallback, useEffect, useRef, useState } from 'react';
import {
  UPDATE_REQUIRED,
  generateQuestion,
  type BotSkill,
  type MatchEnd,
  type MatchStart,
  type RoundEnd,
  type RoundStart,
} from '@brain/shared';
import { socket } from './socket';

/** 서버가 이 시간 안에 응답하지 않으면 실패로 처리 (버튼이 무한정 멈춰 있지 않게) */
const ACK_TIMEOUT_MS = 8000;
const NO_RESPONSE = { ok: false as const, error: '서버 응답이 없어요. 잠시 후 다시 시도해 주세요' };

async function safe<T>(p: Promise<T>): Promise<T | typeof NO_RESPONSE> {
  try {
    return await p;
  } catch {
    return NO_RESPONSE;
  }
}

export type View = { name: 'home' } | { name: 'queue' } | { name: 'room'; code: string } | { name: 'match' };

export interface MatchState {
  info: MatchStart;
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
  rematch: string[];
  opponentLeft: boolean;
}

export function useGame() {
  const [connected, setConnected] = useState(socket.connected);
  const [view, setViewState] = useState<View>({ name: 'home' });
  const [match, setMatchState] = useState<MatchState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [updateRequired, setUpdateRequired] = useState(false);

  // 이벤트 핸들러/액션에서 최신 상태를 동기적으로 읽기 위한 ref
  const viewRef = useRef(view);
  const matchRef = useRef(match);
  const setView = useCallback((v: View) => {
    viewRef.current = v;
    setViewState(v);
  }, []);
  const updateMatch = useCallback((fn: (m: MatchState | null) => MatchState | null) => {
    matchRef.current = fn(matchRef.current);
    setMatchState(matchRef.current);
  }, []);

  useEffect(() => {
    const onConnect = () => setConnected(true);
    const onConnectError = (err: Error) => {
      // 서버가 버전 때문에 거부하면 자동 재접속도 멈춘다
      if (err.message === UPDATE_REQUIRED) setUpdateRequired(true);
      else if (err.message === 'too_many_connections')
        setNotice('같은 네트워크에서 접속이 너무 많아요. 다른 탭을 닫고 새로고침해 주세요');
    };
    const onDisconnect = () => {
      setConnected(false);
      if (viewRef.current.name !== 'home') {
        setNotice('서버와 연결이 끊겼어요');
        updateMatch(() => null);
        setView({ name: 'home' });
      }
    };
    const onMatchStart = (info: MatchStart) => {
      const opponent = info.players.find((p) => p.id !== info.you);
      if (viewRef.current.name === 'queue' && opponent?.isBot)
        setNotice('지금은 대기 중인 상대가 없어서 봇과 대전해요');
      updateMatch(() => ({
        info,
        opponentId: opponent?.id ?? '',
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
        rematch: [],
        opponentLeft: false,
      }));
      setView({ name: 'match' });
    };
    const onRoundStart = (round: RoundStart) => {
      const localStart = performance.now() + round.startsInMs;
      updateMatch((m) =>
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
    const onRoundEnd = (r: RoundEnd) =>
      updateMatch((m) => m && { ...m, phase: 'roundEnd', history: [...m.history, r] });
    const onMatchEnd = (e: MatchEnd) => updateMatch((m) => m && { ...m, phase: 'matchEnd', matchEnd: e });
    const onRematch = (s: { requested: string[] }) => updateMatch((m) => m && { ...m, rematch: s.requested });
    const onOpponentLeft = () => updateMatch((m) => m && { ...m, opponentLeft: true });

    socket.on('connect', onConnect);
    socket.on('connect_error', onConnectError);
    socket.on('disconnect', onDisconnect);
    socket.on('match:start', onMatchStart);
    socket.on('round:start', onRoundStart);
    socket.on('answer:result', onAnswerResult);
    socket.on('score:update', onScore);
    socket.on('round:end', onRoundEnd);
    socket.on('match:end', onMatchEnd);
    socket.on('rematch:status', onRematch);
    socket.on('opponent:left', onOpponentLeft);
    return () => {
      socket.off('connect', onConnect);
      socket.off('connect_error', onConnectError);
      socket.off('disconnect', onDisconnect);
      socket.off('match:start', onMatchStart);
      socket.off('round:start', onRoundStart);
      socket.off('answer:result', onAnswerResult);
      socket.off('score:update', onScore);
      socket.off('round:end', onRoundEnd);
      socket.off('match:end', onMatchEnd);
      socket.off('rematch:status', onRematch);
      socket.off('opponent:left', onOpponentLeft);
    };
  }, [setView, updateMatch]);

  const quickMatch = useCallback(
    async (nickname: string) => {
      setView({ name: 'queue' });
      const res = await safe(socket.timeout(ACK_TIMEOUT_MS).emitWithAck('queue:join', nickname));
      if (!res.ok) {
        setNotice(res.error);
        setView({ name: 'home' });
      }
    },
    [setView],
  );

  const createRoom = useCallback(
    async (nickname: string) => {
      const res = await safe(socket.timeout(ACK_TIMEOUT_MS).emitWithAck('room:create', nickname));
      if (res.ok) setView({ name: 'room', code: res.code });
      else setNotice(res.error);
    },
    [setView],
  );

  const startBot = useCallback(async (nickname: string, skill: BotSkill) => {
    const res = await safe(socket.timeout(ACK_TIMEOUT_MS).emitWithAck('bot:start', { nickname, skill }));
    if (!res.ok) setNotice(res.error);
  }, []);

  const joinRoom = useCallback(async (code: string, nickname: string) => {
    const res = await safe(socket.timeout(ACK_TIMEOUT_MS).emitWithAck('room:join', { code, nickname }));
    if (!res.ok) setNotice(res.error);
    return res.ok;
  }, []);

  const cancelWaiting = useCallback(() => {
    socket.emit(viewRef.current.name === 'room' ? 'room:cancel' : 'queue:leave');
    setView({ name: 'home' });
  }, [setView]);

  /** 답 제출. 즉시 피드백을 위해 로컬에서도 정답 여부를 계산해 돌려준다 (점수는 서버 기준). */
  const answer = useCallback((choice: number): boolean | null => {
    const m = matchRef.current;
    if (!m?.round || m.phase !== 'round') return null;
    const now = performance.now();
    if (now < m.localStart || now > m.localEnd) return null;
    const question = generateQuestion(m.round.game, m.round.seed, m.q);
    if (choice < 0 || choice >= question.choices.length) return null;
    socket.emit('answer', { round: m.round.round, q: m.q, choice });
    updateMatch((x) => x && { ...x, q: x.q + 1 });
    return choice === question.answer;
  }, [updateMatch]);

  const requestRematch = useCallback(() => socket.emit('rematch:request'), []);

  const leaveMatch = useCallback(() => {
    socket.emit('match:leave');
    updateMatch(() => null);
    setView({ name: 'home' });
  }, [setView, updateMatch]);

  return {
    connected,
    updateRequired,
    view,
    match,
    notice,
    clearNotice: () => setNotice(null),
    quickMatch,
    createRoom,
    startBot,
    joinRoom,
    cancelWaiting,
    answer,
    requestRematch,
    leaveMatch,
  };
}

export type Game = ReturnType<typeof useGame>;
