/**
 * 꾸미기 아이템과 코인 규칙. 실력과 상관없는 겉모습만 바꾼다.
 * 가격·보상은 서버가 판단하고, 클라이언트는 같은 표로 화면을 그린다.
 */

export type ItemKind = 'avatar' | 'frame' | 'titleColor' | 'winEffect';

export interface Item {
  id: string;
  kind: ItemKind;
  name: string;
  /** 0이면 처음부터 가지고 있다 */
  price: number;
  /** 그릴 때 쓰는 값 (색, 그라데이션 등) */
  colors: string[];
}

export const ITEM_KINDS: { kind: ItemKind; name: string }[] = [
  { kind: 'avatar', name: '아바타' },
  { kind: 'frame', name: '테두리' },
  { kind: 'titleColor', name: '칭호 색' },
  { kind: 'winEffect', name: '승리 연출' },
];

export const ITEMS: Item[] = [
  // 아바타: 색 원 + 그림 (그림은 클라이언트의 AvatarGlyph)
  { id: 'avatar.bolt', kind: 'avatar', name: '번개', price: 0, colors: ['#7c5cff', '#9b82ff'] },
  { id: 'avatar.star', kind: 'avatar', name: '별', price: 0, colors: ['#ff9f43', '#ffc531'] },
  { id: 'avatar.leaf', kind: 'avatar', name: '새싹', price: 150, colors: ['#20b86a', '#5ee0a0'] },
  { id: 'avatar.moon', kind: 'avatar', name: '달', price: 150, colors: ['#3b4ad9', '#8fb6ff'] },
  { id: 'avatar.heart', kind: 'avatar', name: '하트', price: 200, colors: ['#ff4d7d', '#ff9ab5'] },
  { id: 'avatar.flame', kind: 'avatar', name: '불꽃', price: 250, colors: ['#ff5a2e', '#ffb347'] },
  { id: 'avatar.diamond', kind: 'avatar', name: '보석', price: 400, colors: ['#18b5c9', '#9ff3ff'] },
  { id: 'avatar.crown', kind: 'avatar', name: '왕관', price: 800, colors: ['#c98a00', '#ffe066'] },

  // 테두리
  { id: 'frame.none', kind: 'frame', name: '없음', price: 0, colors: [] },
  { id: 'frame.silver', kind: 'frame', name: '은빛', price: 100, colors: ['#e6ebf2', '#8d98a8'] },
  { id: 'frame.gold', kind: 'frame', name: '황금', price: 300, colors: ['#ffe066', '#c98a00'] },
  { id: 'frame.neon', kind: 'frame', name: '네온', price: 400, colors: ['#7c5cff', '#20d5ff'] },
  { id: 'frame.fire', kind: 'frame', name: '화염', price: 500, colors: ['#ffb347', '#ff2e5b'] },
  { id: 'frame.rainbow', kind: 'frame', name: '무지개', price: 900, colors: ['#ff5a5f', '#ffc531', '#2fd27a', '#4c8dff', '#9b82ff'] },

  // 칭호 색
  { id: 'title.default', kind: 'titleColor', name: '기본', price: 0, colors: ['#c9bbff'] },
  { id: 'title.gold', kind: 'titleColor', name: '골드', price: 150, colors: ['#ffd25e'] },
  { id: 'title.mint', kind: 'titleColor', name: '민트', price: 150, colors: ['#5ee0c9'] },
  { id: 'title.pink', kind: 'titleColor', name: '핑크', price: 150, colors: ['#ff9ab5'] },
  { id: 'title.sky', kind: 'titleColor', name: '하늘', price: 150, colors: ['#8fd3ff'] },

  // 승리 연출 (결과 화면에서 이겼을 때)
  { id: 'win.none', kind: 'winEffect', name: '기본', price: 0, colors: [] },
  { id: 'win.confetti', kind: 'winEffect', name: '꽃가루', price: 300, colors: ['#ffc531', '#ff5a5f', '#4c8dff', '#2fd27a', '#9b82ff'] },
  { id: 'win.stars', kind: 'winEffect', name: '별빛', price: 400, colors: ['#fff6c2', '#ffd25e'] },
  { id: 'win.fireworks', kind: 'winEffect', name: '불꽃놀이', price: 600, colors: ['#ff5a5f', '#ffc531', '#20d5ff'] },
];

export function itemById(id: string): Item | undefined {
  return ITEMS.find((i) => i.id === id);
}

/** 지금 착용 중인 겉모습 */
export interface Look {
  avatar: string;
  frame: string;
  titleColor: string;
  winEffect: string;
}

export const DEFAULT_LOOK: Look = {
  avatar: 'avatar.bolt',
  frame: 'frame.none',
  titleColor: 'title.default',
  winEffect: 'win.none',
};

export const LOOK_KEY: Record<ItemKind, keyof Look> = {
  avatar: 'avatar',
  frame: 'frame',
  titleColor: 'titleColor',
  winEffect: 'winEffect',
};

/** 코인 보상 (연습은 없음) */
export const COIN_REWARD = { match: 10, win: 10, mission: 30, achievement: 50 };

// ───────────── 유료 상품 ─────────────

export type ProductId = 'no_ads';

export const PRODUCTS: Record<ProductId, { name: string; price: number; desc: string }> = {
  no_ads: { name: '광고 제거', price: 3300, desc: '모든 배너 광고가 영구히 사라져요' },
};
