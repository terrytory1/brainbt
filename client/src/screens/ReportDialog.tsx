import { useState } from 'react';
import { REPORT_REASONS, type ReportReason } from '@brain/shared';
import { request } from '../socket';

/** 신고 · 차단 창 (결과 화면, 친구 목록에서) */
export function ReportDialog({
  target,
  onClose,
  onNotice,
  onBlocked,
}: {
  target: { id: string; nickname: string };
  onClose: () => void;
  onNotice: (m: string) => void;
  onBlocked?: () => void;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    if (reason) {
      const r = await request('report', { userId: target.id, reason, detail: detail.trim() || undefined });
      if (!r.ok) {
        setBusy(false);
        return onNotice(r.error);
      }
    }
    if (alsoBlock) {
      const r = await request('block', target.id);
      if (r.ok) onBlocked?.();
    }
    setBusy(false);
    onNotice(reason ? '신고가 접수됐어요' : `${target.nickname}님을 차단했어요`);
    onClose();
  };

  return (
    <div className="overlay" role="dialog" aria-labelledby="report-title">
      <div className="dialog card report">
        <h3 id="report-title">{target.nickname}님 신고 · 차단</h3>
        <fieldset>
          <legend className="muted small-text">신고 사유 (신고 없이 차단만 해도 돼요)</legend>
          {REPORT_REASONS.map((r) => (
            <label key={r} className="radio">
              <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} />
              {r}
            </label>
          ))}
        </fieldset>
        {reason && (
          <textarea
            value={detail}
            maxLength={200}
            placeholder="자세한 내용 (선택)"
            aria-label="자세한 내용"
            onChange={(e) => setDetail(e.target.value)}
          />
        )}
        <label className="radio">
          <input type="checkbox" checked={alsoBlock} onChange={(e) => setAlsoBlock(e.target.checked)} />
          차단하기 (서로 매칭·초대·도전장이 막히고 친구에서 빠져요)
        </label>
        <div className="row2-btn">
          <button className="btn" onClick={onClose}>
            취소
          </button>
          <button className="btn danger" disabled={busy || (!reason && !alsoBlock)} onClick={submit}>
            {reason ? '신고하기' : '차단하기'}
          </button>
        </div>
      </div>
    </div>
  );
}
