import { useState } from 'react';
import { inviteLink } from '../config';

export function Waiting({
  title,
  hint,
  code,
  onCancel,
}: {
  title: string;
  hint?: string;
  code?: string;
  onCancel: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const link = code ? inviteLink(code) : '';

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: '두뇌 배틀', text: '두뇌 배틀 한 판 할래?', url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* 공유 취소 */
    }
  };

  return (
    <main className="screen waiting narrow">
      <div className="spinner" aria-hidden />
      <h2>{title}</h2>
      {hint && <p className="muted">{hint}</p>}
      {code && (
        <section className="card">
          <p className="muted">방 코드</p>
          <p className="room-code">{code}</p>
          <button className="btn primary" onClick={share}>
            {copied ? '링크 복사됨!' : '초대 링크 보내기'}
          </button>
        </section>
      )}
      <button className="btn ghost" onClick={onCancel}>
        취소
      </button>
    </main>
  );
}
