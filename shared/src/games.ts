import { Rng, hashSeed } from './rng';
import { levelFor, makeExpr, type Expr } from './expr';

export const COLOR_IDS = ['red', 'blue', 'green', 'yellow'] as const;
export type ColorId = (typeof COLOR_IDS)[number];

export const COLORS: Record<ColorId, { label: string; hex: string }> = {
  red: { label: '빨강', hex: '#ff5a5f' },
  blue: { label: '파랑', hex: '#4c8dff' },
  green: { label: '초록', hex: '#2fd27a' },
  yellow: { label: '노랑', hex: '#ffc531' },
};

export type GameId = 'math' | 'stroop' | 'compare';

export interface MathQuestion {
  kind: 'math';
  expr: string;
  choices: number[];
  answer: number;
}

export interface StroopQuestion {
  kind: 'stroop';
  /** 글자의 뜻 */
  word: ColorId;
  /** 글자의 실제 색 (정답) */
  ink: ColorId;
  choices: ColorId[];
  /** 고난도: 보기 글자에도 헷갈리는 색을 입힌다 */
  choiceInks: ColorId[] | null;
  answer: number;
}

export interface CompareQuestion {
  kind: 'compare';
  choices: string[];
  answer: number;
}

export type Question = MathQuestion | StroopQuestion | CompareQuestion;

export const GAMES: Record<GameId, { name: string; instruction: string }> = {
  math: { name: '빠른 계산', instruction: '정답을 골라요' },
  stroop: { name: '색깔 판단', instruction: '글자의 뜻 말고 "색깔"을 골라요' },
  compare: { name: '더 큰 쪽', instruction: '값이 더 큰 식을 골라요' },
};

function genMath(rng: Rng, index: number): MathQuestion {
  const e = makeExpr(rng, levelFor(index));
  const set = new Set<number>([e.value]);
  for (const o of rng.shuffle([-10, -3, -2, -1, 1, 2, 3, 10])) {
    if (set.size >= 4) break;
    const v = e.value + o;
    if (v >= 0) set.add(v);
  }
  let guard = 0;
  while (set.size < 4 && guard++ < 50) set.add(e.value + rng.int(4, 20));
  const choices = rng.shuffle([...set]);
  return { kind: 'math', expr: e.text, choices, answer: choices.indexOf(e.value) };
}

function genStroop(rng: Rng, index: number): StroopQuestion {
  const level = levelFor(index, 5, 3);
  const word = rng.pick(COLOR_IDS);
  const ink = rng.next() < 0.25 ? word : rng.pick(COLOR_IDS.filter((c) => c !== word));
  const choices: ColorId[] = level >= 1 ? rng.shuffle([...COLOR_IDS]) : [...COLOR_IDS];
  const choiceInks =
    level >= 2 ? choices.map((c) => rng.pick(COLOR_IDS.filter((x) => x !== c))) : null;
  return { kind: 'stroop', word, ink, choices, choiceInks, answer: choices.indexOf(ink) };
}

/** 난이도가 오를수록 두 값의 차이가 작아진다 */
const MAX_GAP = [10, 8, 6, 5, 4];

function genCompare(rng: Rng, index: number): CompareQuestion {
  const level = levelFor(index);
  let a: Expr;
  let b: Expr;
  let guard = 0;
  do {
    a = makeExpr(rng, level);
    b = makeExpr(rng, Math.max(0, level - (rng.next() < 0.5 ? 1 : 0)));
  } while (
    (a.value === b.value || Math.abs(a.value - b.value) > MAX_GAP[level]) &&
    guard++ < 40
  );
  if (a.value === b.value) b = { text: String(a.value + 1), value: a.value + 1 };
  return { kind: 'compare', choices: [a.text, b.text], answer: a.value > b.value ? 0 : 1 };
}

/** 같은 (game, seed, index)는 언제나 같은 문제 */
export function generateQuestion(game: GameId, seed: number, index: number): Question {
  const rng = new Rng(hashSeed(seed, index));
  switch (game) {
    case 'math':
      return genMath(rng, index);
    case 'stroop':
      return genStroop(rng, index);
    case 'compare':
      return genCompare(rng, index);
  }
}
