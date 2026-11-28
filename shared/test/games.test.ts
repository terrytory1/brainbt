import { describe, expect, it } from 'vitest';
import { COLOR_IDS, GAMES, GAME_IDS, ROUNDS_PER_MATCH, generateQuestion, pickRoundGames } from '../src/games';
import { applyAnswer, SCORE } from '../src/rules';

const SEEDS = [0, 1, 42, 123456789, 0xffffffff];

describe('generateQuestion', () => {
  it('같은 시드/번호면 항상 같은 문제 (서버·클라 동기화의 전제)', () => {
    for (const g of GAME_IDS)
      for (const s of SEEDS)
        for (let i = 0; i < 30; i++)
          expect(generateQuestion(g, s, i)).toEqual(generateQuestion(g, s, i));
  });

  it('시드가 다르면 문제도 달라진다', () => {
    const a = Array.from({ length: 10 }, (_, i) => generateQuestion('math', 1, i));
    const b = Array.from({ length: 10 }, (_, i) => generateQuestion('math', 2, i));
    expect(a).not.toEqual(b);
  });

  it('정답 인덱스가 유효하고 보기가 중복되지 않는다', () => {
    for (const g of GAME_IDS)
      for (const s of SEEDS)
        for (let i = 0; i < 60; i++) {
          const q = generateQuestion(g, s, i);
          expect(q.answer).toBeGreaterThanOrEqual(0);
          expect(q.answer).toBeLessThan(q.choices.length);
          expect(new Set(q.choices as unknown[]).size).toBe(q.choices.length);
        }
  });

  it('빠른 계산: 보기는 4개, 0 이상', () => {
    for (let i = 0; i < 60; i++) {
      const q = generateQuestion('math', 7, i);
      if (q.kind !== 'math') throw new Error();
      expect(q.choices).toHaveLength(4);
      q.choices.forEach((c) => expect(c).toBeGreaterThanOrEqual(0));
    }
  });

  it('색깔 판단: 정답은 글자 색(ink)', () => {
    for (let i = 0; i < 60; i++) {
      const q = generateQuestion('stroop', 9, i);
      if (q.kind !== 'stroop') throw new Error();
      expect(q.choices[q.answer]).toBe(q.ink);
      expect([...q.choices].sort()).toEqual([...COLOR_IDS].sort());
    }
  });

  it('더 큰 쪽: 보기 2개', () => {
    for (let i = 0; i < 60; i++) {
      const q = generateQuestion('compare', 3, i);
      expect(q.choices).toHaveLength(2);
    }
  });
});

describe('applyAnswer', () => {
  it('연속 정답이면 콤보 보너스가 붙는다', () => {
    let s = { score: 0, combo: 0 };
    s = applyAnswer(s, true);
    expect(s.score).toBe(SCORE.base);
    s = applyAnswer(s, true);
    expect(s.score).toBe(SCORE.base * 2 + SCORE.comboBonus);
    expect(s.combo).toBe(2);
  });

  it('오답은 콤보를 끊고 감점하지만 0점 밑으로는 안 내려간다', () => {
    expect(applyAnswer({ score: 30, combo: 5 }, false)).toEqual({ score: 0, combo: 0, delta: -30 });
    expect(applyAnswer({ score: 500, combo: 5 }, false).score).toBe(500 - SCORE.wrongPenalty);
  });
});

describe('새 미니게임', () => {
  it('방향 판단: 정답은 가운데 화살표', () => {
    for (const s of SEEDS)
      for (let i = 0; i < 40; i++) {
        const q = generateQuestion('flanker', s, i);
        if (q.kind !== 'flanker') throw new Error();
        expect(q.arrows).toHaveLength(5);
        expect(q.choices[q.answer]).toBe(q.arrows[2]);
      }
  });

  it('규칙 전환: 규칙에 맞는 답', () => {
    for (const s of SEEDS)
      for (let i = 0; i < 40; i++) {
        const q = generateQuestion('switch', s, i);
        if (q.kind !== 'switch') throw new Error();
        expect(q.number).not.toBe(5);
        const expected = q.rule === 'parity' ? (q.number % 2 ? 0 : 1) : q.number < 5 ? 0 : 1;
        expect(q.answer).toBe(expected);
      }
  });

  it('개수 세기: 정답은 실제 개수, 보기는 오름차순', () => {
    for (const s of SEEDS)
      for (let i = 0; i < 40; i++) {
        const q = generateQuestion('count', s, i);
        if (q.kind !== 'count') throw new Error();
        expect(q.cells).toHaveLength(q.columns * q.columns);
        expect(q.choices[q.answer]).toBe(q.cells.filter((c) => c === q.target).length);
        expect(q.choices).toEqual([...q.choices].sort((a, b) => a - b));
      }
  });

  it('기억 비교: 바로 전 문제의 그림과 비교한다', () => {
    for (const s of SEEDS) {
      let same = 0;
      for (let i = 1; i < 60; i++) {
        const prev = generateQuestion('nback', s, i - 1);
        const q = generateQuestion('nback', s, i);
        if (q.kind !== 'nback' || prev.kind !== 'nback') throw new Error();
        expect(q.answer).toBe(q.symbol === prev.symbol ? 1 : 0);
        same += q.answer;
      }
      expect(same).toBeGreaterThan(5); // "같아요"가 너무 드물지 않게
    }
  });
});

describe('pickRoundGames', () => {
  it('카테고리마다 하나씩, 3라운드', () => {
    for (let t = 0; t < 50; t++) {
      const games = pickRoundGames();
      expect(games).toHaveLength(ROUNDS_PER_MATCH);
      expect(new Set(games.map((g) => GAMES[g].category)).size).toBe(3);
    }
  });
});
