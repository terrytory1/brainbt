/** localStorage는 사생활 보호 모드 등에서 예외가 날 수 있어 감싼다 */
export function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 무시 */
  }
}

// ───────────── 설정 ─────────────

export interface Settings {
  sfx: boolean;
  bgm: boolean;
  vibration: boolean;
  /** 0~1 */
  volume: number;
}

const DEFAULT_SETTINGS: Settings = { sfx: true, bgm: false, vibration: true, volume: 0.7 };

let settings: Settings = (() => {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(load('settings') ?? '{}') };
  } catch {
    return DEFAULT_SETTINGS;
  }
})();
const listeners = new Set<() => void>();

export function getSettings(): Settings {
  return settings;
}

export function updateSettings(patch: Partial<Settings>): void {
  settings = { ...settings, ...patch };
  save('settings', JSON.stringify(settings));
  listeners.forEach((l) => l());
}

export function subscribeSettings(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function vibrate(pattern: number | number[]): void {
  if (!settings.vibration) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* iOS Safari 등 미지원 */
  }
}
