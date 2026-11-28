import { useState } from 'react';
import { COIN_REWARD, ITEMS, ITEM_KINDS, PRODUCTS, type Item, type ItemKind, type Look } from '@brain/shared';
import { IconBack, IconCheck } from '../icons';
import { Avatar, WinEffect, titleColor } from '../look';
import { request } from '../socket';
import type { Game } from '../useGame';
import { Coins } from '../ui';

function Preview({ item, look }: { item: Item; look: Look }) {
  switch (item.kind) {
    case 'avatar':
      return <Avatar look={{ ...look, avatar: item.id }} size={56} />;
    case 'frame':
      return <Avatar look={{ ...look, frame: item.id }} size={56} />;
    case 'titleColor': {
      const c = titleColor({ ...look, titleColor: item.id });
      return (
        <span className="title-chip big" style={{ color: c, background: `${c}26` }}>
          칭호
        </span>
      );
    }
    case 'winEffect':
      return (
        <span className="effect-dots" aria-hidden>
          {(item.colors.length ? item.colors : ['#555']).slice(0, 5).map((c, i) => (
            <i key={i} style={{ background: c }} />
          ))}
        </span>
      );
  }
}

export function Shop({ game, onClose }: { game: Game; onClose: () => void }) {
  const { user, setUser, setNotice } = game;
  const [kind, setKind] = useState<ItemKind>('avatar');
  const [busy, setBusy] = useState(false);
  const [previewEffect, setPreviewEffect] = useState<{ id: string; n: number } | null>(null);
  const [checkout, setCheckout] = useState<{ paymentId: string; amount: number } | null>(null);

  if (!user)
    return (
      <main className="screen narrow">
        <div className="spinner" />
      </main>
    );

  const owned = new Set(user.owned);
  const equipped = new Set(Object.values(user.look));

  const act = async (fn: () => Promise<{ ok: boolean; error?: string; user?: typeof user }>, done?: string) => {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) return setNotice(r.error ?? '실패했어요');
    if (r.user) setUser(r.user);
    if (done) setNotice(done);
  };

  const buy = (item: Item) =>
    act(async () => {
      const r = await request('shop:buy', item.id);
      if (r.ok) {
        // 사면 바로 착용
        const e = await request('shop:equip', item.id);
        return e.ok ? e : r;
      }
      return r;
    }, `${item.name}을(를) 샀어요`);

  const equip = (item: Item) => act(() => request('shop:equip', item.id));

  const startPurchase = async () => {
    setBusy(true);
    const r = await request('purchase:start', 'no_ads');
    setBusy(false);
    if (!r.ok) return setNotice(r.error);
    // 실제 결제대행사를 붙이면 여기서 그 회사 결제창을 띄운다. 지금은 테스트 결제 확인창
    setCheckout({ paymentId: r.paymentId, amount: r.amount });
  };

  const confirmPurchase = async () => {
    if (!checkout) return;
    const id = checkout.paymentId;
    setCheckout(null);
    await act(() => request('purchase:confirm', id), '광고가 사라졌어요. 고마워요!');
  };

  const items = ITEMS.filter((i) => i.kind === kind);

  return (
    <main className="screen shop">
      <div className="screen-head">
        <button className="icon-btn" aria-label="뒤로" onClick={onClose}>
          <IconBack size={22} />
        </button>
        <h2 className="screen-title">상점</h2>
        <Coins n={user.coins} />
      </div>
      <p className="muted small-text left">
        코인은 대전 +{COIN_REWARD.match}, 승리 +{COIN_REWARD.win}, 미션 +{COIN_REWARD.mission}, 업적 +
        {COIN_REWARD.achievement}으로 모여요. 꾸미기는 실력과 상관없는 겉모습만 바꿔요.
      </p>

      <div className="kind-tabs" role="tablist">
        {ITEM_KINDS.map((k) => (
          <button
            key={k.kind}
            role="tab"
            aria-selected={kind === k.kind}
            className={kind === k.kind ? 'on' : ''}
            onClick={() => setKind(k.kind)}
          >
            {k.name}
          </button>
        ))}
      </div>

      <div className="shop-grid">
        {items.map((item) => {
          const has = owned.has(item.id);
          const on = equipped.has(item.id);
          const afford = user.coins >= item.price;
          return (
            <div key={item.id} className={`shop-item ${on ? 'on' : ''}`}>
              <div className="shop-preview">
                <Preview item={item} look={user.look} />
              </div>
              <b>{item.name}</b>
              {on ? (
                <span className="equipped with-icon">
                  <IconCheck size={16} /> 착용 중
                </span>
              ) : has ? (
                <button className="btn small" disabled={busy} onClick={() => equip(item)}>
                  착용
                </button>
              ) : (
                <button className="btn small primary" disabled={busy || !afford} onClick={() => buy(item)}>
                  <Coins n={item.price} />
                </button>
              )}
              {item.kind === 'winEffect' && item.colors.length > 0 && (
                <button
                  className="link-btn"
                  onClick={() => setPreviewEffect((p) => ({ id: item.id, n: (p?.n ?? 0) + 1 }))}
                >
                  미리보기
                </button>
              )}
            </div>
          );
        })}
      </div>

      <section className="card product">
        <h3>{PRODUCTS.no_ads.name}</h3>
        <p className="muted small-text left">{PRODUCTS.no_ads.desc}</p>
        {user.noAds ? (
          <p className="with-icon ok-text">
            <IconCheck size={18} /> 구매 완료
          </p>
        ) : (
          <button className="btn primary" disabled={busy} onClick={startPurchase}>
            {PRODUCTS.no_ads.price.toLocaleString()}원에 구매
          </button>
        )}
      </section>

      {previewEffect && <WinEffect key={previewEffect.n} effect={previewEffect.id} />}

      {checkout && (
        <div className="overlay" role="alertdialog" aria-labelledby="pay-title">
          <div className="dialog card">
            <h3 id="pay-title">테스트 결제</h3>
            <p>
              {PRODUCTS.no_ads.name} · <b>{checkout.amount.toLocaleString()}원</b>
            </p>
            <p className="muted small-text">아직 실제 결제가 연결되지 않아 돈이 청구되지 않아요.</p>
            <div className="row2-btn">
              <button className="btn" onClick={() => setCheckout(null)}>
                취소
              </button>
              <button className="btn primary" onClick={confirmPurchase}>
                결제하기
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
