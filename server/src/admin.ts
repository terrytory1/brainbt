import { GAMES, MATCH_MODE_NAMES, kstDate, type GameId } from '@brain/shared';
import type { Store } from './db';

/** 운영 통계: 최근 N일 */
export function adminStats(store: Store, days = 14) {
  const today = Date.now();
  const dayList = Array.from({ length: days }, (_, i) => kstDate(new Date(today - (days - 1 - i) * 86400_000)));
  const since = dayList[0];

  const dauRows = store.all<{ day: string; n: number }>(
    'select day, count(*) as n from daily_users where day >= ? group by day',
    since,
  );
  const dau = dayList.map((day) => ({ day, users: dauRows.find((r) => r.day === day)?.n ?? 0 }));

  const metric = (name: string) =>
    store.all<{ dim: string; n: number }>(
      'select dim, sum(count) as n from metrics where name = ? and day >= ? group by dim',
      name,
      since,
    );
  const byDim = (rows: { dim: string; n: number }[]) => Object.fromEntries(rows.map((r) => [r.dim, r.n]));

  const matchesByMode = byDim(metric('match'));
  const rounds = byDim(metric('round'));
  const abandons = byDim(metric('abandon'));
  const practice = byDim(metric('practice'));
  const games = (Object.keys(GAMES) as GameId[]).map((g) => {
    const played = rounds[g] ?? 0;
    const left = abandons[g] ?? 0;
    return {
      game: g,
      name: GAMES[g].name,
      rounds: played,
      abandons: left,
      abandonRate: played ? Math.round((left / played) * 1000) / 10 : 0,
      practice: practice[g] ?? 0,
    };
  });

  const count = (sql: string) => store.get<{ n: number }>(sql)!.n;
  return {
    days: dayList,
    totals: {
      users: count('select count(*) as n from users'),
      googleLinked: count('select count(*) as n from users where google_sub is not null'),
      noAds: count('select count(*) as n from users where no_ads = 1'),
      paid: count("select coalesce(sum(amount), 0) as n from purchases where status = 'paid' and provider != 'mock'"),
      testPaid: count("select count(*) as n from purchases where status = 'paid' and provider = 'mock'"),
    },
    dau,
    matchesByMode,
    games,
    reports: store.all<{
      id: number;
      target_id: string;
      target_nickname: string;
      reason: string;
      detail: string | null;
      created_at: number;
    }>('select id, target_id, target_nickname, reason, detail, created_at from reports order by id desc limit 50'),
  };
}

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** 관리자용 간단한 표 페이지 (외부 라이브러리 없이) */
export function renderAdmin(s: ReturnType<typeof adminStats>): string {
  const maxDau = Math.max(1, ...s.dau.map((d) => d.users));
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>두뇌 배틀 관리</title>
<style>
body{font-family:system-ui,'Malgun Gothic',sans-serif;background:#14122b;color:#f4f2ff;margin:0;padding:24px;max-width:960px;margin:auto}
h1{font-size:1.4rem}h2{font-size:1.05rem;margin-top:28px;color:#c9bbff}
table{border-collapse:collapse;width:100%;font-size:.92rem}th,td{padding:6px 10px;border-bottom:1px solid #3a3570;text-align:left}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}.muted{color:#a9a4d6}
.bar{height:10px;background:#9b82ff;border-radius:4px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
.card{background:#26225096;border:1px solid #3a3570;border-radius:12px;padding:12px}.card b{display:block;font-size:1.5rem}
</style></head><body>
<h1>두뇌 배틀 운영 통계 <span class="muted">(최근 ${s.days.length}일, 한국 시간)</span></h1>
<div class="cards">
<div class="card"><span class="muted">전체 계정</span><b>${s.totals.users}</b></div>
<div class="card"><span class="muted">구글 연결</span><b>${s.totals.googleLinked}</b></div>
<div class="card"><span class="muted">광고 제거</span><b>${s.totals.noAds}</b></div>
<div class="card"><span class="muted">실결제 합계</span><b>${s.totals.paid.toLocaleString()}원</b><span class="muted">테스트 결제 ${s.totals.testPaid}건</span></div>
</div>
<h2>하루 접속자</h2>
<table><tr><th>날짜</th><th class="n">접속자</th><th style="width:50%"></th></tr>
${s.dau.map((d) => `<tr><td>${d.day}</td><td class="n">${d.users}</td><td><div class="bar" style="width:${(d.users / maxDau) * 100}%"></div></td></tr>`).join('')}
</table>
<h2>모드별 판수</h2>
<table><tr><th>모드</th><th class="n">판수</th></tr>
${Object.entries(s.matchesByMode).map(([m, n]) => `<tr><td>${esc(MATCH_MODE_NAMES[m as keyof typeof MATCH_MODE_NAMES] ?? m)}</td><td class="n">${n}</td></tr>`).join('') || '<tr><td class="muted" colspan="2">아직 없음</td></tr>'}
</table>
<h2>게임별 인기 · 이탈률</h2>
<p class="muted">이탈률 = 그 게임 라운드 도중에 누군가 나간 비율 (연습 제외)</p>
<table><tr><th>게임</th><th class="n">대전 라운드</th><th class="n">도중 이탈</th><th class="n">이탈률</th><th class="n">연습 선택</th></tr>
${s.games.map((g) => `<tr><td>${esc(g.name)}</td><td class="n">${g.rounds}</td><td class="n">${g.abandons}</td><td class="n">${g.abandonRate}%</td><td class="n">${g.practice}</td></tr>`).join('')}
</table>
<h2>최근 신고</h2>
<table><tr><th>시각</th><th>대상</th><th>사유</th><th>내용</th></tr>
${s.reports.map((r) => `<tr><td>${new Date(r.created_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</td><td>${esc(r.target_nickname)} <span class="muted">${esc(r.target_id.slice(0, 8))}</span></td><td>${esc(r.reason)}</td><td>${esc(r.detail)}</td></tr>`).join('') || '<tr><td class="muted" colspan="4">신고 없음</td></tr>'}
</table>
</body></html>`;
}
