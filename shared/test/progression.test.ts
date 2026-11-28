import { describe, expect, it } from 'vitest';
import {
  DAILY_MISSION_COUNT,
  eloDelta,
  dailyMissions,
  kstDate,
  playerLevel,
  roundAbility,
  seasonOf,
  seasonStartRating,
  tierFor,
  xpForLevel,
} from '../src/progression';

describe('레이팅', () => {
  it('비슷한 실력이면 승패에 따라 같은 폭으로 움직인다', () => {
    expect(eloDelta(1000, 1000, 1, 32)).toBe(16);
    expect(eloDelta(1000, 1000, 0, 32)).toBe(-16);
    expect(eloDelta(1000, 1000, 0.5, 32)).toBe(0);
  });

  it('강한 상대를 이기면 더 많이 오른다', () => {
    expect(eloDelta(1000, 1400, 1, 32)).toBeGreaterThan(eloDelta(1000, 600, 1, 32));
  });

  it('티어 경계', () => {
    expect(tierFor(899).id).toBe('bronze');
    expect(tierFor(900).id).toBe('silver');
    expect(tierFor(1100).id).toBe('gold');
    expect(tierFor(2000).id).toBe('diamond');
  });

  it('새 시즌은 지난 시즌과 기본값의 중간에서 시작', () => {
    expect(seasonStartRating(null)).toBe(1000);
    expect(seasonStartRating(1400)).toBe(1200);
    expect(seasonStartRating(800)).toBe(900);
  });
});

describe('시간', () => {
  it('한국 시간 기준 날짜/시즌', () => {
    // UTC 15:30 = KST 다음날 00:30
    const d = new Date('2026-11-30T15:30:00Z');
    expect(kstDate(d)).toBe('2026-12-01');
    expect(seasonOf(d)).toBe('2026-12');
  });
});

describe('레벨', () => {
  it('누적 경험치로 레벨 계산', () => {
    expect(playerLevel(0)).toEqual({ level: 1, current: 0, needed: 100 });
    expect(playerLevel(100).level).toBe(2);
    expect(playerLevel(xpForLevel(5) + 10)).toMatchObject({ level: 5, current: 10 });
  });
});

describe('능력치', () => {
  it('0~100 범위', () => {
    expect(roundAbility('math', 0)).toBe(0);
    expect(roundAbility('math', 1e6)).toBe(100);
    const mid = roundAbility('math', 2000);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(100);
  });
});

describe('일일 미션', () => {
  it('날짜마다 모두에게 같은 3개, 비슷한 미션은 같이 안 나온다', () => {
    for (let day = 1; day <= 60; day++) {
      const date = kstDate(new Date(Date.UTC(2026, 0, day)));
      const a = dailyMissions(date);
      expect(a.map((m) => m.id)).toEqual(dailyMissions(date).map((m) => m.id));
      expect(a).toHaveLength(DAILY_MISSION_COUNT);
      const families = a.map((m) => m.id.replace(/\d+$/, ''));
      expect(new Set(families).size).toBe(families.length);
    }
  });
});
