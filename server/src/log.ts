/**
 * 한 줄에 JSON 하나씩 찍는 로거. 호스팅 서비스 로그 화면에서 검색/필터하기 쉽다.
 * 예: {"t":"2026-11-28T07:00:00.000Z","level":"info","event":"match_end","reason":"complete"}
 */
type Level = 'info' | 'warn' | 'error';

const silent = process.env.LOG_SILENT === '1' || !!process.env.VITEST;

function write(level: Level, event: string, data: Record<string, unknown> = {}): void {
  if (silent) return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, event, ...data });
  if (level === 'error') console.error(line);
  else console.log(line);
}

export const log = {
  info: (event: string, data?: Record<string, unknown>) => write('info', event, data),
  warn: (event: string, data?: Record<string, unknown>) => write('warn', event, data),
  error: (event: string, data?: Record<string, unknown>) => write('error', event, data),
};

export function errorInfo(err: unknown): Record<string, unknown> {
  return err instanceof Error ? { error: err.message, stack: err.stack } : { error: String(err) };
}
