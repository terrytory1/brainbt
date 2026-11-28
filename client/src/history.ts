import { useCallback, useEffect, useRef, useState } from 'react';
import type { Game } from './useGame';

/**
 * 브라우저 뒤로가기/앞으로가기를 앱 화면 이동과 맞춘다.
 * - 탭·오버레이마다 주소가 있다 (/practice, /ranking, /friends, /me, /rules, /settings)
 * - 게임(대기·매치)에 들어가면 /play 기록을 하나 쌓는다
 * - 게임 중 뒤로가기: 진행 중인 대전이면 확인창, 대기 중이면 취소, 끝났거나 혼자 연습이면 그냥 나가기
 */

export type Tab = 'home' | 'practice' | 'rank' | 'friends' | 'profile';
export type Overlay = 'rules' | 'settings' | 'shop' | 'privacy' | 'terms' | null;

interface Entry {
  tab: Tab;
  overlay: Overlay;
  play?: boolean;
  /** 앱 안에서 쌓은 기록 깊이 (0이면 더 뒤로 가면 사이트를 떠난다) */
  depth: number;
}

const TAB_PATHS: Record<Tab, string> = {
  home: '/',
  practice: '/practice',
  rank: '/ranking',
  friends: '/friends',
  profile: '/me',
};
const OVERLAY_PATHS: Record<Exclude<Overlay, null>, string> = {
  rules: '/rules',
  settings: '/settings',
  shop: '/shop',
  privacy: '/privacy',
  terms: '/terms',
};
const PLAY_PATH = '/play';

function fromPath(pathname: string): { tab: Tab; overlay: Overlay } {
  const tab = (Object.keys(TAB_PATHS) as Tab[]).find((t) => TAB_PATHS[t] === pathname);
  if (tab) return { tab, overlay: null };
  const overlay = (Object.keys(OVERLAY_PATHS) as Exclude<Overlay, null>[]).find((o) => OVERLAY_PATHS[o] === pathname);
  return { tab: 'home', overlay: overlay ?? null };
}

const current = (): Entry | null => (history.state && typeof history.state.depth === 'number' ? history.state : null);
const pathOf = (e: Entry) => (e.play ? PLAY_PATH : e.overlay ? OVERLAY_PATHS[e.overlay] : TAB_PATHS[e.tab]);

/** 진행 중인 대전이라 나가면 기권패가 되는지 */
export function leavingForfeits(game: Game): boolean {
  const m = game.match;
  return game.view.name === 'match' && !!m && m.phase !== 'matchEnd' && m.info.mode !== 'practice';
}

export function useAppHistory(game: Game) {
  const [route, setRoute] = useState<{ tab: Tab; overlay: Overlay }>(() => {
    const e = current();
    return e && !e.play ? { tab: e.tab, overlay: e.overlay } : fromPath(location.pathname);
  });
  const [confirmLeave, setConfirmLeave] = useState(false);
  const ignoreNextPop = useRef(false);
  const gameRef = useRef(game);
  gameRef.current = game;
  const routeRef = useRef(route);
  routeRef.current = route;

  // 첫 진입: 지금 주소를 앱 기록으로 표시 (?room= ?challenge= 같은 쿼리는 그대로 둔다)
  useEffect(() => {
    if (current()) return;
    const r = fromPath(location.pathname);
    const path = (r.overlay ? OVERLAY_PATHS[r.overlay] : TAB_PATHS[r.tab]) + location.search;
    history.replaceState({ ...r, depth: 0 } satisfies Entry, '', path);
  }, []);

  const push = (e: Omit<Entry, 'depth'>) => {
    const entry: Entry = { ...e, depth: (current()?.depth ?? 0) + 1 };
    history.pushState(entry, '', pathOf(entry));
  };

  const goTab = useCallback((tab: Tab) => {
    if (tab === routeRef.current.tab && !routeRef.current.overlay) return;
    push({ tab, overlay: null });
    setRoute({ tab, overlay: null });
  }, []);

  const openOverlay = useCallback((overlay: Overlay) => {
    if (!overlay) return;
    push({ tab: routeRef.current.tab, overlay });
    setRoute({ tab: routeRef.current.tab, overlay });
  }, []);

  const closeOverlay = useCallback(() => {
    const e = current();
    if (e?.overlay && e.depth > 0) return history.back();
    // 오버레이 주소로 바로 들어온 경우: 뒤로 갈 곳이 없으니 탭으로 바꿔치기
    const tab = routeRef.current.tab;
    history.replaceState({ tab, overlay: null, depth: e?.depth ?? 0 } satisfies Entry, '', TAB_PATHS[tab]);
    setRoute({ tab, overlay: null });
  }, []);

  // 게임에 들어가면 /play 기록을 쌓고, 게임이 끝나 홈으로 오면 그 기록을 걷어낸다
  const inGame = game.view.name !== 'home';
  useEffect(() => {
    const e = current();
    if (inGame && !e?.play) {
      push({ tab: routeRef.current.tab, overlay: null, play: true });
    } else if (!inGame && e?.play) {
      ignoreNextPop.current = true;
      history.back();
    }
  }, [inGame]);

  useEffect(() => {
    const onPop = () => {
      const e = current();
      if (ignoreNextPop.current) {
        ignoreNextPop.current = false;
        if (e) setRoute({ tab: e.tab, overlay: e.overlay });
        return;
      }
      const g = gameRef.current;
      if (g.view.name !== 'home') {
        // 게임 중에 뒤로가기를 눌렀다 (브라우저는 이미 /play 밖으로 나간 상태)
        if (g.view.name === 'queue' || g.view.name === 'room') return g.cancelWaiting();
        if (leavingForfeits(g)) {
          // 화면은 그대로 두고 /play 기록을 다시 쌓은 뒤 물어본다
          push({ tab: routeRef.current.tab, overlay: null, play: true });
          setConfirmLeave(true);
          return;
        }
        return g.leaveMatch();
      }
      if (e?.play) {
        // 앞으로가기로 끝난 게임 기록에 들어옴: 건너뛴다
        history.back();
        return;
      }
      setRoute(e ? { tab: e.tab, overlay: e.overlay } : fromPath(location.pathname));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // 진행 중인 대전에서 탭을 닫거나 새로고침하려 하면 브라우저가 한 번 물어본다
  const guard = leavingForfeits(game);
  useEffect(() => {
    if (!guard) return;
    const onBeforeUnload = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [guard]);

  /** 게임 화면의 [나가기] 버튼 */
  const requestLeave = useCallback(() => {
    if (leavingForfeits(gameRef.current)) setConfirmLeave(true);
    else gameRef.current.leaveMatch();
  }, []);

  return {
    tab: route.tab,
    overlay: route.overlay,
    goTab,
    openOverlay,
    closeOverlay,
    requestLeave,
    confirmLeave,
    cancelLeave: () => setConfirmLeave(false),
    acceptLeave: () => {
      setConfirmLeave(false);
      gameRef.current.leaveMatch();
    },
  };
}
