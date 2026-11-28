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

export type GameId = 'math' | 'compare' | 'stroop' | 'flanker' | 'switch' | 'count' | 'nback';

export const DIRS = ['up', 'left', 'right', 'down'] as const;
export type Dir = (typeof DIRS)[number];
export const ARROWS: Record<Dir, string> = { up: '↑', left: '←', right: '→', down: '↓' };

export type SwitchRule = 'parity' | 'size';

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

export interface FlankerQuestion {
  kind: 'flanker';
  /** 가운데(2번) 화살표가 정답 */
  arrows: Dir[];
  choices: Dir[];
  answer: number;
}

export interface SwitchQuestion {
  kind: 'switch';
  rule: SwitchRule;
  number: number;
  choices: string[];
  answer: number;
}

export interface CountQuestion {
  kind: 'count';
  /** 격자 칸 (빈 칸은 '') */
  cells: string[];
  columns: number;
  target: string;
  choices: number[];
  answer: number;
}

export interface NbackQuestion {
  kind: 'nback';
  symbol: string;
  /** 첫 문제: 비교할 대상이 없으니 기억만 */
  first: boolean;
  choices: string[];
  answer: number;
}

export type Question =
  | MathQuestion
  | StroopQuestion
  | CompareQuestion
  | FlankerQuestion
  | SwitchQuestion
  | CountQuestion
  | NbackQuestion;

export type Category = 'calc' | 'focus' | 'memory';

export const CATEGORIES: Record<Category, { name: string; games: GameId[] }> = {
  calc: { name: '계산', games: ['math', 'compare'] },
  focus: { name: '집중', games: ['stroop', 'flanker', 'switch'] },
  memory: { name: '관찰·기억', games: ['count', 'nback'] },
};

export interface GameMeta {
  name: string;
  /** 카운트다운에 보여주는 한 줄 설명 */
  instruction: string;
  /** 룰 설명 화면용 */
  rules: string[];
  category: Category;
  /** 보통 사람이 한 문제 푸는 데 걸리는 시간(ms). 봇 속도와 능력치 기준에 쓴다 */
  paceMs: number;
}

export const GAMES: Record<GameId, GameMeta> = {
  math: {
    name: '빠른 계산',
    instruction: '정답을 골라요',
    rules: ['식의 답을 4개 보기 중에서 골라요.', '풀수록 덧셈 → 두 자리 → 곱셈 → 섞인 식으로 어려워져요.'],
    category: 'calc',
    paceMs: 1150,
  },
  compare: {
    name: '더 큰 쪽',
    instruction: '값이 더 큰 식을 골라요',
    rules: ['두 식을 계산해서 값이 더 큰 쪽을 눌러요.', '갈수록 두 값의 차이가 작아져서 정확히 계산해야 해요.'],
    category: 'calc',
    paceMs: 1350,
  },
  stroop: {
    name: '색깔 판단',
    instruction: '글자의 뜻 말고 "색깔"을 골라요',
    rules: [
      '화면의 글자가 "무슨 색으로 칠해져 있는지"를 골라요.',
      '예: 초록색으로 쓰인 "빨강" → 정답은 초록',
      '갈수록 보기 순서가 섞이고, 보기 글자에도 헷갈리는 색이 칠해져요.',
    ],
    category: 'focus',
    paceMs: 850,
  },
  flanker: {
    name: '방향 판단',
    instruction: '가운데 화살표의 방향만 골라요',
    rules: [
      '화살표 5개 중 "가운데" 화살표가 가리키는 방향을 골라요.',
      '양옆 화살표는 일부러 헷갈리게 다른 방향을 가리켜요.',
      '갈수록 좌우 → 상하좌우로 늘어나요. 키보드 방향키도 돼요.',
    ],
    category: 'focus',
    paceMs: 650,
  },
  switch: {
    name: '규칙 전환',
    instruction: '위에 나온 규칙대로 숫자를 판단해요',
    rules: [
      '위에 나온 규칙으로 숫자를 판단해요.',
      '파란 규칙: 홀수인지 짝수인지',
      '빨간 규칙: 5보다 작은지 큰지',
      '처음엔 규칙이 하나씩 나오다가 나중엔 랜덤으로 바뀌어요.',
    ],
    category: 'focus',
    paceMs: 950,
  },
  count: {
    name: '개수 세기',
    instruction: '찾는 모양이 몇 개인지 세요',
    rules: ['격자에서 위에 나온 모양이 몇 개인지 세요.', '갈수록 칸이 많아지고 ●와 ○처럼 비슷한 모양이 섞여요.'],
    category: 'memory',
    paceMs: 1700,
  },
  nback: {
    name: '기억 비교',
    instruction: '바로 전 그림과 같은지 판단해요',
    rules: [
      '그림이 하나씩 나와요. 지금 그림이 "바로 전" 그림과 같은지 골라요.',
      '첫 그림은 비교할 게 없으니 기억만 하고 넘어가요.',
    ],
    category: 'memory',
    paceMs: 800,
  },
};

export const GAME_IDS = Object.keys(GAMES) as GameId[];

export const ROUNDS_PER_MATCH = 3;

/** 한 판의 라운드 구성: 카테고리마다 하나씩, 순서는 랜덤 */
export function pickRoundGames(rand: () => number = Math.random): GameId[] {
  const picks = Object.values(CATEGORIES).map((c) => c.games[Math.floor(rand() * c.games.length)]);
  for (let i = picks.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [picks[i], picks[j]] = [picks[j], picks[i]];
  }
  return picks.slice(0, ROUNDS_PER_MATCH);
}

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

function genFlanker(rng: Rng, index: number): FlankerQuestion {
  const level = levelFor(index, 4, 3);
  const dirs: Dir[] = level >= 2 ? [...DIRS] : ['left', 'right'];
  const center = rng.pick(dirs);
  const others = dirs.filter((d) => d !== center);
  const congruent = rng.next() < [0.5, 0.35, 0.35, 0.25][level];
  let arrows: Dir[];
  if (congruent) arrows = Array(5).fill(center);
  else if (level >= 3) arrows = Array.from({ length: 5 }, () => rng.pick(others)); // 주변이 제각각
  else arrows = Array(5).fill(rng.pick(others));
  arrows[2] = center;
  return { kind: 'flanker', arrows, choices: dirs, answer: dirs.indexOf(center) };
}

const SWITCH_CHOICES: Record<SwitchRule, string[]> = {
  parity: ['홀수', '짝수'],
  size: ['5보다 작다', '5보다 크다'],
};

function genSwitch(rng: Rng, index: number): SwitchQuestion {
  // 처음엔 규칙 하나씩 익히고, 그다음부터 랜덤으로 바뀐다
  const rule: SwitchRule = index < 3 ? 'parity' : index < 6 ? 'size' : rng.next() < 0.5 ? 'parity' : 'size';
  const number = rng.pick([1, 2, 3, 4, 6, 7, 8, 9]);
  const answer = rule === 'parity' ? (number % 2 === 1 ? 0 : 1) : number < 5 ? 0 : 1;
  return { kind: 'switch', rule, number, choices: SWITCH_CHOICES[rule], answer };
}

/** 개수 세기: 난이도가 오르면 칸이 많아지고 비슷한 모양이 섞인다 */
const COUNT_POOLS = [
  ['●', '▲'],
  ['●', '▲', '■'],
  ['●', '▲', '■'],
  ['●', '▲', '■', '★'],
  ['●', '○', '■', '◆'],
];

function genCount(rng: Rng, index: number): CountQuestion {
  const level = levelFor(index);
  const columns = level < 2 ? 3 : 4;
  const size = columns * columns;
  const pool = COUNT_POOLS[level];
  const target = rng.pick(pool);
  const n = level < 2 ? rng.int(2, 6) : rng.int(3, 9);
  const distractors = pool.filter((s) => s !== target);
  const cells: string[] = Array.from({ length: size }, (_, i) =>
    i < n ? target : rng.next() < 0.25 ? '' : rng.pick(distractors),
  );
  rng.shuffle(cells);

  const set = new Set<number>([n]);
  for (const o of rng.shuffle([-2, -1, 1, 2, 3])) {
    if (set.size >= 4) break;
    if (n + o >= 0 && n + o <= size) set.add(n + o);
  }
  const choices = [...set].sort((a, b) => a - b);
  return { kind: 'count', cells, columns, target, choices, answer: choices.indexOf(n) };
}

const NBACK_SYMBOLS = ['●', '▲', '■', '★', '◆', '♥'];
const NBACK_SAME_P = 0.4;

/** 기억 비교용 그림 순서. i번 그림은 i-1번에 의존하므로 처음부터 계산한다 (문제 수가 적어 비용 무시 가능) */
export function nbackSequence(seed: number, upTo: number): string[] {
  const seq: string[] = [];
  for (let k = 0; k <= upTo; k++) {
    const rng = new Rng(hashSeed(seed ^ 0x5bd1e995, k));
    const prev = seq[k - 1];
    if (prev !== undefined && rng.next() < NBACK_SAME_P) seq.push(prev);
    else seq.push(rng.pick(NBACK_SYMBOLS.filter((s) => s !== prev)));
  }
  return seq;
}

function genNback(seed: number, index: number): NbackQuestion {
  const seq = nbackSequence(seed, index);
  const symbol = seq[index];
  if (index === 0) return { kind: 'nback', symbol, first: true, choices: ['기억했어요'], answer: 0 };
  return {
    kind: 'nback',
    symbol,
    first: false,
    choices: ['달라요', '같아요'],
    answer: symbol === seq[index - 1] ? 1 : 0,
  };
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
    case 'flanker':
      return genFlanker(rng, index);
    case 'switch':
      return genSwitch(rng, index);
    case 'count':
      return genCount(rng, index);
    case 'nback':
      return genNback(seed, index);
  }
}
