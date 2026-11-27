import type { Rng } from './rng';

export interface Expr {
  text: string;
  value: number;
}

const MINUS = '−';
const TIMES = '×';

/** 문제 번호가 올라갈수록 난이도 상승 */
export function levelFor(index: number, step = 4, max = 4): number {
  return Math.min(max, Math.floor(index / step));
}

/** 난이도별 사칙연산 식 (결과는 항상 0 이상 정수) */
export function makeExpr(rng: Rng, level: number): Expr {
  switch (level) {
    case 0: {
      const a = rng.int(1, 9);
      const b = rng.int(1, 9);
      return { text: `${a} + ${b}`, value: a + b };
    }
    case 1: {
      if (rng.next() < 0.5) {
        const a = rng.int(10, 49);
        const b = rng.int(1, 9);
        return { text: `${a} + ${b}`, value: a + b };
      }
      const a = rng.int(10, 30);
      const b = rng.int(1, 9);
      return { text: `${a} ${MINUS} ${b}`, value: a - b };
    }
    case 2: {
      const a = rng.int(2, 9);
      const b = rng.int(2, 9);
      return { text: `${a} ${TIMES} ${b}`, value: a * b };
    }
    case 3: {
      const r = rng.next();
      if (r < 0.35) {
        const a = rng.int(12, 79);
        const b = rng.int(11, 49);
        return { text: `${a} + ${b}`, value: a + b };
      }
      if (r < 0.7) {
        const a = rng.int(30, 99);
        const b = rng.int(11, a - 1);
        return { text: `${a} ${MINUS} ${b}`, value: a - b };
      }
      const a = rng.int(3, 12);
      const b = rng.int(6, 12);
      return { text: `${a} ${TIMES} ${b}`, value: a * b };
    }
    default: {
      const a = rng.int(2, 9);
      const b = rng.int(2, 9);
      if (rng.next() < 0.5) {
        const c = rng.int(1, 20);
        return { text: `${a} ${TIMES} ${b} + ${c}`, value: a * b + c };
      }
      const c = rng.int(1, a * b - 1);
      return { text: `${a} ${TIMES} ${b} ${MINUS} ${c}`, value: a * b - c };
    }
  }
}
