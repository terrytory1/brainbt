import type { GameId } from './games';

/** 한 판 = 라운드 3개 */
export const ROUND_GAMES: GameId[] = ['math', 'stroop', 'compare'];

export const TIMING = {
  /** 라운드 시작 전 카운트다운 */
  countdownMs: 3000,
  /** 라운드 진행 시간 */
  roundMs: 20000,
  /** 라운드 결과 표시 시간 */
  betweenRoundsMs: 4000,
  /** 네트워크 지연 보정: 종료 후 이 시간까지 도착한 답은 인정 */
  graceMs: 400,
  /** 이보다 빠른 연타는 오답 처리 (매크로 방지) */
  minAnswerIntervalMs: 120,
};
export type Timing = typeof TIMING;

export const SCORE = {
  base: 100,
  comboBonus: 10,
  maxCombo: 10,
  wrongPenalty: 50,
};

export interface ScoreState {
  score: number;
  combo: number;
}

/** 서버(판정)와 클라이언트(표시)가 같은 규칙을 쓴다 */
export function applyAnswer(
  state: ScoreState,
  correct: boolean,
): ScoreState & { delta: number } {
  if (correct) {
    const combo = Math.min(state.combo + 1, SCORE.maxCombo);
    const delta = SCORE.base + (combo - 1) * SCORE.comboBonus;
    return { score: state.score + delta, combo, delta };
  }
  const delta = -Math.min(SCORE.wrongPenalty, state.score);
  return { score: state.score + delta, combo: 0, delta };
}
