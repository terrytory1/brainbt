import { APP_VERSION, PLATFORM } from '../config';
import { IconArrowUp } from '../icons';

/** TODO(앱 출시 시): 스토어 URL 확정되면 연결 */
const STORE_URL: Partial<Record<typeof PLATFORM, string>> = {
  // ios: 'https://apps.apple.com/app/idXXXXXXXXX',
  // android: 'https://play.google.com/store/apps/details?id=XXX',
};

export function UpdateRequired() {
  const storeUrl = STORE_URL[PLATFORM];
  return (
    <div className="app">
      <main className="screen waiting narrow">
        <div className="logo">
          <IconArrowUp size={56} />
        </div>
        <h2>업데이트가 필요해요</h2>
        <p className="muted">새 버전이 나왔어요. 최신 버전으로 업데이트한 뒤 다시 대결해 주세요.</p>
        {PLATFORM === 'web' ? (
          <button className="btn primary" onClick={() => location.reload()}>
            새로고침
          </button>
        ) : (
          storeUrl && (
            <a className="btn primary" href={storeUrl}>
              스토어에서 업데이트
            </a>
          )
        )}
        <p className="muted small-text">현재 버전 {APP_VERSION}</p>
      </main>
    </div>
  );
}
