import { levelFor, type BotSkill, type GameId, type Question } from '@brain/shared';

/** speed: 반응시간 배수 (작을수록 빠름), accuracy: 기본 정답률 */
const PROFILE: Record<BotSkill, { speed: number; accuracy: number }> = {
  easy: { speed: 1.45, accuracy: 0.75 },
  normal: { speed: 1.0, accuracy: 0.86 },
  hard: { speed: 0.72, accuracy: 0.94 },
};

/** 게임별 기본 반응시간(ms). 사람 기준 평균 정도 */
const BASE_MS: Record<GameId, number> = {
  math: 1150,
  compare: 1350,
  stroop: 850,
  flanker: 650,
  switch: 950,
  count: 1700,
  nback: 800,
};

const NAMES = ['번개봇', '계산봇', '집중봇', '두뇌봇', '반짝봇'];

export function botName(): string {
  return NAMES[Math.floor(Math.random() * NAMES.length)];
}

export interface BotMove {
  delayMs: number;
  choice: number;
}

/**
 * 봇의 다음 수: 언제(delay) 무엇을(choice) 고를지.
 * 문제가 어려워질수록 느려지고 정답률이 떨어진다.
 */
export function botThink(
  skill: BotSkill,
  game: GameId,
  q: number,
  question: Question,
  rand: () => number = Math.random,
): BotMove {
  const p = PROFILE[skill];
  const level = levelFor(q);
  const delayMs = Math.round(BASE_MS[game] * p.speed * (1 + level * 0.12) * (0.7 + rand() * 0.7));
  const accuracy = Math.max(0.5, p.accuracy - level * 0.03);

  let choice = question.answer;
  if (rand() >= accuracy) {
    const n = question.choices.length;
    choice = (question.answer + 1 + Math.floor(rand() * (n - 1))) % n;
  }
  return { delayMs, choice };
}
