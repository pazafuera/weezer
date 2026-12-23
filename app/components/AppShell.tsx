'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useWeezer, AppStep, getProgressState, countCategorizedSongs, countBucketedSongs } from '../context/WeezerContext';
import {
  saveNoticeCopy,
  isSaveIndicatorStep,
  SAVE_NOTICE_MS,
} from '../lib/saveStatus';
import { FULL_SONG_POOL } from '../data/constants';
import { useFanhood, fanhoodGamesPlayed } from '../lib/fanhood';
import { TOTAL_GAMES } from '../lib/leaderboard';
import { FlyingWIcon } from './SharedUI';
import WeezerAccountDrawer from './WeezerAccountDrawer';
import BucketGuide from './BucketGuide';

export default function AppShell({
  children,
  fullWidth = false,
  fullBleed = false,
}: {
  children: React.ReactNode;
  fullWidth?: boolean;
  /** The child step owns the whole main area (no max-width, no
      padding) — used by the Lore game's full-bleed stage. Header
      and footer are untouched. */
  fullBleed?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [gamesOpen, setGamesOpen] = useState(false);
  const [accountDrawerOpen, setAccountDrawerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [bucketsOpen, setBucketsOpen] = useState(false);

  const openAccountDrawer = () => setAccountDrawerOpen(true);
  const closeAccountDrawer = () => setAccountDrawerOpen(false);

  const closeHelp = () => setHelpOpen(false);
  const closeBuckets = () => setBucketsOpen(false);

  // HELP → "Replay the deck tutorial": hand the request to
  // Step1Deck by two routes. The sessionStorage flag is set
  // before navigating, so a deck that mounts on arrival picks
  // it up; the window event reaches a deck that is already
  // mounted on the triage step. (Same-step navigateTo doesn't
  // remount the deck, so the event is the live route there.)
  // The deck clears the flag when the tour actually opens.
  const replayTutorial = () => {
    try {
      window.sessionStorage.setItem('weezer-deck-tutorial-force', '1');
    } catch (e) {
      // sessionStorage unavailable — the event below still
      // covers a deck that is already on screen.
    }
    setHelpOpen(false);
    if (step === 'triage') {
      window.dispatchEvent(new CustomEvent('weezer:replay-tutorial'));
    }
    // preserveOrigins (UAT P-3): a replay is a detour, not a move
    // on — without it this navigation wiped every recorded return
    // origin, and Backs on tracked steps visited before the replay
    // fell back to their hardcoded destinations afterward.
    navigateTo('triage', undefined, { preserveOrigins: true });
  };

  const {
    step,
    userId,
    userProfile,
    stranded,
    loadingUser,
    navigateTo,
    handleSignOut,
    isShell,
    pendingRequestsCount = 0,
    friendsList = [],
    refreshFriends,
    triageMap,
    masterList,
    saveState,
  } = useWeezer();

  // The save indicator's line (durability overhaul, Nov 7; the
  // owner's scope + transience rulings later that day): the copy
  // comes from app/lib/saveStatus.ts and renders ONLY on the
  // ranking-editing steps (triage, refine, final review) — a
  // save notice is only relevant where ranking edits happen.
  // The state itself stays global in the context, so arriving
  // on an editing step mid-save still shows the truth. On the
  // strip the success notice is transient: 'saved' shows for
  // SAVE_NOTICE_MS from its confirmation time and then clears;
  // the warning phases persist while their condition lasts.
  // The timer below only re-derives the copy when the window
  // ends — it is keyed to the saveState object itself, so any
  // newer state (a fresh 'Saving…', a warning, a newer 'saved')
  // cancels it in cleanup before it can fire; nothing stale can
  // stomp a newer state.
  const [saveNoticeNow, setSaveNoticeNow] = useState(() => Date.now());
  useEffect(() => {
    if (saveState.phase !== 'saved' || saveState.savedAt === null) return;
    const remaining = saveState.savedAt + SAVE_NOTICE_MS - Date.now();
    if (remaining <= 0) return;
    const t = setTimeout(() => setSaveNoticeNow(Date.now()), remaining);
    return () => clearTimeout(t);
  }, [saveState]);
  const saveIndicatorText = isSaveIndicatorStep(step)
    ? saveNoticeCopy(saveState, saveNoticeNow)
    : null;
  const saveIndicatorClass =
    saveState.phase === 'failed'
      ? 'bg-rose-600 text-white'
      : saveState.phase === 'local-only'
        ? 'bg-amber-300 text-slate-900'
        : 'bg-[#005ea8] text-blue-50';

  const closeMenu = () => setMenuOpen(false);

  // SHEET MOTION (Mark, Dec 21, 2026) — native-app feel: the
  // panel rides the iOS sheet spring curve in AND out (closing
  // used to just vanish), the backdrop fades with it and tracks
  // the drag, the page underneath scales down a touch with
  // rounded corners, and the rows stagger in.
  const SHEET_CURVE = 'cubic-bezier(0.32, 0.72, 0, 1)';
  const [sheetEntered, setSheetEntered] = useState(false);
  const [sheetClosing, setSheetClosing] = useState(false);
  const sheetActive = menuOpen || gamesOpen;
  useEffect(() => {
    if (!sheetActive) {
      setSheetEntered(false);
      return;
    }
    setSheetClosing(false);
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => setSheetEntered(true));
    });
    const fallback = window.setTimeout(() => setSheetEntered(true), 600);
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
      window.clearTimeout(fallback);
    };
  }, [sheetActive]);
  const closeSheetAnimated = (which: 'menu' | 'games') => {
    setSheetClosing(true);
    // The unmount waits out the 540ms transitions — at
    // 340ms the panel vanished mid-slide and the page
    // snapped back to full size (Mark's recording,
    // Dec 21, 2026).
    window.setTimeout(() => {
      if (which === 'games') setGamesOpen(false);
      else setMenuOpen(false);
      setSheetClosing(false);
    }, 560);
  };

  // SWIPE-DOWN-TO-DISMISS for the bottom sheets (Mark, Dec 20,
  // 2026). Native non-passive listeners, not React props: with
  // React's passive touch handling the browser claimed the
  // gesture for scrolling and fired touchcancel, so the drag
  // only worked intermittently. Here a downward drag starting
  // at the sheet's scroll top is preventDefault-ed, follows
  // the finger, and past ~90px the sheet closes; otherwise it
  // snaps back. One shared panel ref — only one sheet can be
  // open at a time.
  const [sheetDragY, setSheetDragY] = useState(0);
  const sheetDragYRef = useRef(0);
  const sheetPanelRef = useRef<HTMLDivElement | null>(null);
  const sheetCloseRef = useRef<() => void>(() => {});
  sheetCloseRef.current = gamesOpen
    ? () => closeSheetAnimated('games')
    : () => closeSheetAnimated('menu');
  useEffect(() => {
    const el = sheetPanelRef.current;
    if (!el || (!menuOpen && !gamesOpen)) return;
    let startY = 0;
    let startScroll = 0;
    let dragging = false;
    const onStart = (e: TouchEvent) => {
      startY = e.touches[0].clientY;
      startScroll = el.scrollTop;
      dragging = false;
    };
    const onMove = (e: TouchEvent) => {
      const dy = e.touches[0].clientY - startY;
      if (startScroll <= 0 && dy > 0) {
        dragging = true;
        e.preventDefault();
        sheetDragYRef.current = dy;
        setSheetDragY(dy);
      }
    };
    const onEnd = () => {
      if (dragging && sheetDragYRef.current > 90) {
        sheetCloseRef.current();
      }
      dragging = false;
      sheetDragYRef.current = 0;
      setSheetDragY(0);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [menuOpen, gamesOpen]);
  const sheetPanelStyle: React.CSSProperties = {
    transform:
      sheetClosing || !sheetEntered
        ? 'translateY(102%)'
        : sheetDragY
          ? `translateY(${sheetDragY}px)`
          : 'translateY(0px)',
    transition: sheetDragY
      ? 'none'
      : `transform 540ms ${SHEET_CURVE}`,
  };
  const sheetBackdropStyle: React.CSSProperties = {
    opacity:
      sheetClosing || !sheetEntered
        ? 0
        : sheetDragY
          ? Math.max(0, 0.4 * (1 - sheetDragY / 420))
          : 0.4,
    transition: sheetDragY ? 'none' : 'opacity 420ms ease',
  };
  const sheetRowStyle = (delayMs: number): React.CSSProperties => ({
    opacity: sheetEntered && !sheetClosing ? 1 : 0,
    transform:
      sheetEntered && !sheetClosing
        ? 'translateY(0px)'
        : 'translateY(10px)',
    transition: `opacity 380ms ease ${delayMs}ms, transform 460ms ${SHEET_CURVE} ${delayMs}ms`,
  });
  const pageFxStyle: React.CSSProperties | undefined = sheetActive
    ? {
        transform: sheetClosing ? 'scale(1)' : 'scale(0.965)',
        borderRadius: sheetClosing ? 0 : 26,
        overflow: 'hidden',
        transition: `transform 540ms ${SHEET_CURVE}, border-radius 540ms ${SHEET_CURVE}`,
        transformOrigin: '50% 0%',
      }
    : undefined;

  // OPEN HELP — the help sheet below is owned here, but one of
  // its openers lives in the triage step's chrome (the HelpButton
  // in SharedUI, carried by both the deck progress row and the
  // list progress bar). Same window-event pattern as the tutorial
  // replay: the button dispatches 'weezer:open-help', this
  // listener opens the sheet. (The menu's Help item, below, calls
  // setHelpOpen directly.)
  useEffect(() => {
    const onOpenHelp = () => setHelpOpen(true);
    window.addEventListener('weezer:open-help', onOpenHelp);
    return () => window.removeEventListener('weezer:open-help', onOpenHelp);
  }, []);

  // REFRESH FRIENDS DATA WHEN THE MENU OPENS — once per opening,
  // on the closed→open transition only. The latest refreshFriends
  // is held in a ref, so this effect never depends on the
  // function's identity: listing a per-render closure here once
  // meant every provider re-render — including the ones this very
  // fetch causes when it setState's fresh friend arrays —
  // re-fired the fetch, looping the whole app several times a
  // second while the menu stood open. On the phone that churn
  // starved every tap (✕, backdrop, nav rows) and the menu read
  // as locked; touch has no Escape to break out with. Firing on
  // the transition makes that loop impossible from this side,
  // whatever the provider does.
  const refreshFriendsRef = useRef(refreshFriends);
  useEffect(() => {
    refreshFriendsRef.current = refreshFriends;
  }, [refreshFriends]);
  const menuWasOpenRef = useRef(false);
  useEffect(() => {
    const justOpened = menuOpen && !menuWasOpenRef.current;
    menuWasOpenRef.current = menuOpen;
    if (justOpened && userId) {
      refreshFriendsRef.current?.();
    }
  }, [menuOpen, userId]);

  // NO SHELL OVERLAY SURVIVES A STEP CHANGE. Every way of landing
  // on a step — nav rows, dashboard tiles, guard bounces, deep
  // links, sign-out — funnels through navigateTo → setStep, so
  // tying the close to `step` itself (rather than trusting each
  // button to remember to close first) is the structural
  // guarantee: whatever path got the user here, arriving on a
  // new step dismisses the menu, the help sheet, the bucket
  // sheet, and the account drawer. Nothing that opens an overlay
  // changes the step as part of opening it, so this never
  // fights a flow that needs an overlay up.
  useEffect(() => {
    setMenuOpen(false);
    setGamesOpen(false);
    setHelpOpen(false);
    setBucketsOpen(false);
    setAccountDrawerOpen(false);
  }, [step]);

  // ESCAPE closes the topmost shell layer — menu, help sheet,
  // bucket sheet. None of them had a keyboard dismissal (the
  // account drawer, which has its own Escape handling, sits
  // above all three: while it's open, this handler stands down
  // and lets the drawer's handler take the key).
  useEffect(() => {
    if (!menuOpen && !gamesOpen && !helpOpen && !bucketsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || accountDrawerOpen) return;
      if (bucketsOpen) setBucketsOpen(false);
      else if (helpOpen) setHelpOpen(false);
      else if (gamesOpen) closeSheetAnimated('games');
      else if (menuOpen) closeSheetAnimated('menu');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen, gamesOpen, helpOpen, bucketsOpen, accountDrawerOpen]);

  // UNIFIED PROGRESSION STATE — one rule shared with dashboard, navigateTo, URL guard.
  const progress = getProgressState(triageMap, masterList);
  // Sorted yet? Drives the Sort/Rank tab (Mark, Dec 22,
  // 2026): no songs sorted -> the tab is Sort and lands on
  // Orientation; once sorting has started the tab is Rank
  // and lands on the ranking flow.
  const sortedCount = countBucketedSongs(triageMap);

  // RANKING PROJECT COMPLETION — drives where the "The Ranking
  // Project" group sits in the menu (see the nav render below).
  // Sorting is complete when every catalog song is categorized —
  // a real bucket OR a "Don't Know It" mark (countCategorizedSongs
  // against the full pool; the same counter behind triage's own
  // "Categorize All Songs (n/206)" completion state). Refinement
  // is complete when a fully ranked master list exists — the
  // hasRefinedMaster rule inside getProgressState, exposed as
  // isMasterUnlocked: the master list is the refine step's
  // finished product, so this means the user finished refining,
  // not merely visited the step.
  const sortingComplete =
    countCategorizedSongs(triageMap) === FULL_SONG_POOL.length;
  const rankingProjectComplete =
    sortingComplete && progress.isMasterUnlocked;

  // NAV ITEM CONFIGURATION
  interface NavItem {
    label: string;
    step: AppStep;
    requiresAuth?: boolean;
    hideIf?: boolean;
    disabled?: boolean;
    /** The unlock condition shown on the row while it is locked
     *  (UAT P-1b) — derived from the same progression guard that
     *  disables the row (getProgressState / resolveGuardedStep),
     *  never invented: Refine's gate is one rated song; My
     *  Rankings' and the Sweater Thread's gate is a refined list,
     *  which Refine produces. */
    unlockHint?: string;
    /** Which menu section carries the row (see the nav render below). */
    group?: 'ranking' | 'fanhood' | 'game';
    /** Lands on the lore step with its leaderboard view open
     *  (Stage 3): the click also sets the session flag + event the
     *  lore step listens for. */
  }

  // Array order matters: each section's rows render in the
  // relative order they appear here.
  const navItems: NavItem[] = [
    {
      label: 'Dashboard',
      step: 'dashboard',
      group: 'fanhood',
    },
    {
      label: 'How It Works',
      step: 'orientation',
      hideIf: Object.keys(triageMap).length > 0,
      group: 'ranking',
    },
    {
      label: 'Sort',
      step: 'triage',
      group: 'ranking',
    },
    {
      label: 'Refine',
      step: 'rank_buckets',
      disabled: !progress.isRefineUnlocked,
      unlockHint: "Unlocks once you've rated a song",
      group: 'ranking',
    },
    {
      label: 'My Rankings',
      step: 'final',
      disabled: !progress.isMasterUnlocked,
      unlockHint: 'Unlocks after Refine',
      // Once the project is done, the finished list is a
      // fanhood artifact, not a ranking step (owner,
      // Nov 9, 2026): the row moves to the Fanhood section
      // (landing right after Dashboard, before the Thread).
      // While sorting/refining is still in progress it
      // stays in the Ranking Project section.
      group: rankingProjectComplete ? 'fanhood' : 'ranking',
    },
    {
      label: 'Sweater Thread',
      step: 'wrapped',
      disabled: !progress.isWrappedUnlocked,
      unlockHint: 'Unlocks after Refine',
      group: 'fanhood',
    },
    {
      label: 'Weezerverse',
      step: 'fan_stats',
      group: 'fanhood',
    },
    {
      label: 'Fan Friends',
      step: 'friends',
      requiresAuth: true,
      group: 'fanhood',
    },
    {
      label: 'Shareables',
      step: 'shareables',
      group: 'fanhood',
    },
    {
      // The lore game is the front door (owner, Nov 9, 2026):
      // open to everyone, no triage gate — this row is never
      // disabled and carries no unlock hint. It is the ONLY
      // game row (owner, later Nov 9): the separate
      // leaderboard row is gone — once all five rounds are
      // played, this row's pill and destination become the
      // leaderboard (see renderNavButton).
      label: 'Back to the Shack',
      step: 'lore',
      group: 'game',
    },
  ];

  // FILTER NAV ITEMS
  const visibleNavItems = navItems.filter((item) => {
    if (item.requiresAuth && !userId) return false;
    if (item.hideIf) return false;
    return true;
  });

  // The two sections' rows, each in their configured relative
  // order. Both sections render identically wherever they sit;
  // only their order in the nav changes (see the nav render).
  const rankingGroupItems = visibleNavItems.filter(
    (item) => item.group === 'ranking'
  );
  const fanhoodGroupItems = visibleNavItems.filter(
    (item) => item.group === 'fanhood'
  );
  const gameGroupItems = visibleNavItems.filter(
    (item) => item.group === 'game'
  );

  const activeFriendsCount = Array.isArray(friendsList) ? friendsList.length : 0;

  // The Shack row morphs with progress (owner, Nov 9, 2026):
  // the pill reads Play! before the first round and Next
  // round while rounds remain — it does NOT retire after one
  // round — and once all five are in, the pill and the row's
  // destination become the leaderboard.
  const fanhood = useFanhood();
  const shackRoundsPlayed = fanhoodGamesPlayed(fanhood);
  const shackComplete = shackRoundsPlayed >= TOTAL_GAMES;

  return (
    /* The shell carries the poster backdrop now (the Nov 5
       foundation move): flat #DCEEF8 with the dashboard's halftone
       dot layer — the exact recipe StepGarage2 bleeds over the old
       slate. Every step inherits it; the refreshed pages keep their
       negative-margin bleeds this round (harmless duplication — the
       same backdrop over itself). The lore step paints its own
       explicit slate backing (see StepLore) because its gradient
       backdrop is translucent and the game must not change. */
    <div
      className="min-h-screen bg-[#DCEEF8] font-sans text-slate-900 flex flex-col selection:bg-amber-300 selection:text-slate-950"
      style={{
        backgroundImage:
          'radial-gradient(rgba(0,114,206,0.10) 1.2px, transparent 1.3px)',
        backgroundSize: '22px 22px',
      }}
    >
      <div className="flex flex-1 flex-col" style={pageFxStyle}>
      {/* WEEZER BLUE TOP HEADER (SCALED UP FOR DESKTOP) */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 sm:px-6 lg:px-8 h-14 lg:h-16 flex items-center justify-between">
          <button
            onClick={() => navigateTo(userId ? 'dashboard' : 'splash')}
            className="flex items-center gap-2.5 lg:gap-3 text-left cursor-pointer group"
          >
            <div className="w-8 h-8 lg:w-9 lg:h-9 bg-[#0072CE] text-white rounded-xl flex items-center justify-center shadow-xs group-hover:bg-blue-50 transition-colors">
              <FlyingWIcon className="w-5 h-5 lg:w-6 lg:h-6 text-white" />
            </div>
            <div>
              <span className="text-[17px] lg:text-xl font-black tracking-tight text-[#0C1220] block leading-none">
                Ranking Weezer
              </span>
            </div>
          </button>

          <div className="flex items-center gap-2 lg:gap-3">
            {userId && pendingRequestsCount > 0 && (
              <button
                onClick={() => navigateTo('friends')}
                className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs px-3 py-1.5 rounded-full flex items-center gap-1.5 cursor-pointer transition-all shadow-xs"
              >
                <span>👥</span>
                <span>{pendingRequestsCount}</span>
              </button>
            )}

            {!userId && !loadingUser && (
              <button
                onClick={() => navigateTo('login', 'login')}
                className="cursor-pointer rounded-full bg-[#0072CE] px-4 py-2 text-[13px] font-black text-white shadow-xs transition-colors hover:bg-blue-600"
              >
                Sign In
              </button>
            )}

            {userId && (
              <button
                onClick={openAccountDrawer}
                aria-label="Account & Profile"
                title="Account & Profile"
                className="w-9 h-9 lg:w-10 lg:h-10 flex items-center justify-center rounded-full bg-[#0072CE] text-white font-black text-sm shadow-xs hover:bg-blue-600 transition-colors cursor-pointer"
              >
                {userProfile?.displayName
                  ? userProfile.displayName.charAt(0).toUpperCase()
                  : userProfile?.username
                    ? userProfile.username.charAt(0).toUpperCase()
                    : '👤'}
              </button>
            )}

          </div>
        </div>
        {/* SAVE INDICATOR (durability overhaul, Nov 7): a slim
            second row INSIDE the sticky header. Renders only on
            the ranking-editing steps (triage, refine, final
            review) and only while there is a save state worth
            stating — the success notice clears itself a few
            seconds after the confirmed write; warnings stay
            until the condition clears. */}
        {saveIndicatorText && (
          <div
            className={`px-4 py-1 text-center text-[11px] font-bold tracking-wide ${saveIndicatorClass}`}
          >
            {saveIndicatorText}
          </div>
        )}
      </header>

      {/* MAIN CONTENT AREA */}
      <main
        className={
          fullBleed
            ? 'flex flex-1 w-full flex-col transition-all duration-300'
            : `flex-1 w-full mx-auto px-6 py-4 sm:p-6 lg:p-8 transition-all duration-300 ${
                fullWidth ? 'max-w-7xl' : 'max-w-5xl lg:max-w-6xl'
              }`
        }
      >
        {children}
      </main>

      {/* GLOBAL VISIBLE PAGE FOOTER */}
      <footer className="border-t border-slate-200/80 bg-white py-6 mt-auto text-center">
        <div className="max-w-7xl mx-auto px-6 sm:px-6 lg:px-8 space-y-2">
          <div className="flex items-center justify-center gap-2">
            <div className="w-5 h-5 bg-[#0072CE] text-white rounded-md flex items-center justify-center">
              <FlyingWIcon className="w-3 h-3 text-white" />
            </div>
            <span className="text-[10px] font-black text-slate-900 tracking-tight whitespace-nowrap">
              Ranking Weezer
            </span>
          </div>

          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            The Weezer Song Ranking Project
          </p>

          <p className="text-[10px] font-medium text-slate-400 max-w-xl mx-auto leading-relaxed">
            Fan site. Not affiliated with Weezer. ·{' '}
            <Link href="/terms" className="font-bold text-slate-500 hover:text-[#0072CE] underline underline-offset-2">
              Terms of Use
            </Link>{' '}
            ·{' '}
            <Link href="/privacy" className="font-bold text-slate-500 hover:text-[#0072CE] underline underline-offset-2">
              Privacy Policy
            </Link>
          </p>
        </div>
      </footer>
      </div>

      {/* MORE SHEET — rethought (Mark, Dec 20, 2026): the tab
          bar, the Games sheet, the dashboard, and the header
          avatar already cover Sort, My List, both games, the
          Leaderboard, and the account — More carries only
          what's left: Refine, Sweater Thread, Weezerverse,
          Fan Friends, Shareables, and Help. Swipe down
          anywhere on the sheet to dismiss it. */}
      {menuOpen && (
        <div
          className="fixed inset-x-0 top-0 z-50 overflow-hidden"
          style={{
            bottom: 'calc(62px + env(safe-area-inset-bottom))',
          }}
        >
          <div
            onClick={() => closeSheetAnimated('menu')}
            className="absolute inset-0 bg-slate-950"
            style={sheetBackdropStyle}
          />
          <div
            ref={sheetPanelRef}
            style={sheetPanelStyle}
            className="absolute inset-x-0 bottom-0 max-h-full overflow-y-auto overscroll-contain rounded-t-[24px] bg-white shadow-2xl"
          >
            <div className="rounded-t-[24px] bg-[#0C1220] px-5 pb-3.5 pt-2.5">
              <div className="mx-auto h-1 w-9 rounded-full bg-white/25" />
              <div className="mt-2 flex items-center gap-3">
                <span className="text-[17px] font-black tracking-tight text-white">
                  More
                </span>
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => closeSheetAnimated('menu')}
                  className="ml-auto flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-[13px] font-black text-white transition-colors hover:bg-white/20"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="px-5 pb-8 pt-3">
              {!userId && !loadingUser && (
                <div className="flex gap-2 pb-4">
                  <button
                    onClick={() => {
                      closeMenu();
                      navigateTo('login', 'signup');
                    }}
                    className="flex-1 cursor-pointer rounded-xl bg-[#0072CE] py-2.5 text-center text-xs font-black text-white transition-colors hover:bg-blue-600"
                  >
                    Create An Account
                  </button>
                  <button
                    onClick={() => {
                      closeMenu();
                      navigateTo('login', 'login');
                    }}
                    className="flex-1 cursor-pointer rounded-xl bg-slate-100 py-2.5 text-center text-xs font-black text-slate-800 transition-colors hover:bg-slate-200"
                  >
                    Sign In
                  </button>
                </div>
              )}
              <div className="divide-y divide-slate-100">
                {[
                  {
                    label: 'Refine',
                    step: 'rank_buckets' as AppStep,
                    disabled: !progress.isRefineUnlocked,
                    unlockHint: "Unlocks once you've rated a song",
                  },
                  {
                    label: 'Sweater Thread',
                    step: 'wrapped' as AppStep,
                    disabled: !progress.isWrappedUnlocked,
                    unlockHint: 'Unlocks after Refine',
                  },
                  { label: 'Weezerverse', step: 'fan_stats' as AppStep },
                  ...(userId
                    ? [{ label: 'Fan Friends', step: 'friends' as AppStep }]
                    : []),
                  { label: 'Shareables', step: 'shareables' as AppStep },
                ].map((item, i) => (
                  <button
                    key={item.label}
                    style={sheetRowStyle(50 + Math.min(i, 6) * 45)}
                    disabled={item.disabled}
                    onClick={() => {
                      if (item.disabled) return;
                      closeMenu();
                      navigateTo(item.step);
                    }}
                    className={`flex w-full items-center justify-between py-[18px] text-left text-base font-bold text-[#0C1220] ${
                      item.disabled
                        ? 'cursor-not-allowed opacity-40'
                        : 'cursor-pointer'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.disabled && item.unlockHint ? (
                      <span className="text-right text-[11px] font-bold text-slate-400">
                        {item.unlockHint}
                      </span>
                    ) : (
                      <span className="text-slate-300">›</span>
                    )}
                  </button>
                ))}
              </div>

              <button
                onClick={() => {
                  closeMenu();
                  setHelpOpen(true);
                }}
                className="mt-2 flex w-full cursor-pointer items-center gap-2.5 py-3 text-left text-[13px] font-bold text-slate-500"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0072CE] text-[11px] font-black leading-none text-white">
                  ?
                </span>
                <span>Help</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* GAMES SHEET — the bottom bar's Games tab: the two
          games, nothing else. */}
      {gamesOpen && (
        <div
          className="fixed inset-x-0 top-0 z-50 overflow-hidden"
          style={{
            bottom: 'calc(62px + env(safe-area-inset-bottom))',
          }}
        >
          <div
            onClick={() => closeSheetAnimated('games')}
            className="absolute inset-0 bg-slate-950"
            style={sheetBackdropStyle}
          />
          <div
            ref={sheetPanelRef}
            style={sheetPanelStyle}
            className="absolute inset-x-0 bottom-0 overscroll-contain rounded-t-[24px] bg-white shadow-2xl"
          >
            <div className="rounded-t-[24px] bg-[#0C1220] px-5 pb-3.5 pt-2.5">
              <div className="mx-auto h-1 w-9 rounded-full bg-white/25" />
              <div className="mt-2 flex items-center gap-3">
                <span className="text-[17px] font-black tracking-tight text-white">
                  Games
                </span>
                <span
                  className="flex h-5 items-end gap-[2px]"
                  aria-hidden
                >
                  {[7, 12, 17, 21, 24, 18, 12, 8, 13, 18, 22, 24, 19, 13, 9, 14, 18, 11].map(
                    (h, i) => (
                      <span
                        key={i}
                        className="w-[3px] rounded-full"
                        style={{
                          height: `${h}px`,
                          background:
                            'linear-gradient(to top, #FFAA28, #35B6FF)',
                        }}
                      />
                    )
                  )}
                </span>
                <button
                  type="button"
                  aria-label="Close games"
                  onClick={() => closeSheetAnimated('games')}
                  className="ml-auto flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-[13px] font-black text-white transition-colors hover:bg-white/20"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="divide-y divide-slate-100 px-5 pb-8 pt-2">
              <button
                onClick={() => {
                  setGamesOpen(false);
                  navigateTo('songless');
                }}
                className="flex w-full cursor-pointer items-center gap-3 py-[18px] text-left"
                style={sheetRowStyle(70)}
              >
                <span className="min-w-0">
                  <span className="block text-[17px] font-black leading-tight text-[#0C1220]">
                    My Name Is ___
                  </span>
                  <span className="mt-1.5 inline-block rounded-full bg-[#E9F4FC] px-2.5 py-[3px] text-[10px] font-black uppercase tracking-widest text-[#0072CE]">
                    Name That Tune
                  </span>
                </span>
                <span className="ml-auto shrink-0 text-xl leading-none text-slate-300">
                  ›
                </span>
              </button>
              <button
                onClick={() => {
                  setGamesOpen(false);
                  navigateTo('lore');
                }}
                className="flex w-full cursor-pointer items-center gap-3 py-[18px] text-left"
                style={sheetRowStyle(140)}
              >
                <span className="min-w-0">
                  <span className="block text-[17px] font-black leading-tight text-[#0C1220]">
                    Back to the Shack
                  </span>
                  <span className="mt-1.5 inline-block rounded-full bg-amber-100 px-2.5 py-[3px] text-[10px] font-black uppercase tracking-widest text-amber-800">
                    Trivia
                  </span>
                </span>
                <span className="ml-auto shrink-0 text-xl leading-none text-slate-300">
                  ›
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* BOTTOM TAB BAR (Nav B, Mark, Dec 20, 2026) — fixed,
          app-style: Home / Sort / Games / My List / More. Shown
          from the first page on (Mark, Dec 20, 2026: it was odd
          that the splash had no bar but Orientation did); the
          login flow keeps its own chrome, and full-screen
          overlays (the deck, sheets, drawers) sit above it. */}
      {step !== 'login' && (
        <>
          <div
            aria-hidden
            className="bg-white"
            style={{
              height: 'calc(62px + env(safe-area-inset-bottom))',
            }}
          />
          <nav
            className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0C1220]"
            style={{
              paddingBottom: 'env(safe-area-inset-bottom)',
            }}
          >
            <div className="mx-auto flex h-[62px] max-w-7xl items-center px-2 lg:px-8">
              {(
                [
                  {
                    label: 'Home',
                    active: step === 'dashboard',
                    onClick: () =>
                      navigateTo(userId ? 'dashboard' : 'splash'),
                    icon: (
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M3 10.5 12 3l9 7.5M5.5 9v11h13V9"
                      />
                    ),
                  },
                  {
                    label: sortedCount > 0 ? 'Rank' : 'Sort',
                    active: [
                      'orientation',
                      'instant',
                      'triage',
                      'rank_buckets',
                      'master',
                    ].includes(step),
                    onClick: () =>
                      navigateTo(
                        sortedCount > 0 ? 'rank_buckets' : 'orientation'
                      ),
                    icon: (
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M7 4v13m0 0-3.5-3.5M7 17l3.5-3.5M17 20V7m0 0 3.5 3.5M17 7l-3.5 3.5"
                      />
                    ),
                  },
                  {
                    label: 'My Rankings',
                    active: step === 'final' || step === 'list_empty',
                    onClick: () => navigateTo('final'),
                    icon: (
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M8.5 6h12M8.5 12h12M8.5 18h12M4 6h.01M4 12h.01M4 18h.01"
                      />
                    ),
                  },
                  {
                    label: 'Games',
                    active: step === 'lore' || step === 'songless',
                    onClick: () => {
                      setMenuOpen(false);
                      setGamesOpen(true);
                    },
                    icon: (
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M6.5 8h11A5.5 5.5 0 0 1 23 13.5c0 2.5-2 4.5-4.5 4.5-1.2 0-2.3-.5-3.1-1.3L14.5 15h-5l-.9 1.7c-.8.8-1.9 1.3-3.1 1.3C3 18 1 16 1 13.5A5.5 5.5 0 0 1 6.5 8ZM7 11v4M5 13h4M17.5 11.5h.01M20 14.5h.01"
                      />
                    ),
                  },
                  {
                    label: 'More',
                    active: menuOpen,
                    onClick: () => {
                      setGamesOpen(false);
                      setMenuOpen(true);
                    },
                    icon: (
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M5 12h.01M12 12h.01M19 12h.01"
                      />
                    ),
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.label}
                  onClick={tab.onClick}
                  className={`flex h-full flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 transition-colors ${
                    tab.active
                      ? 'text-[#35B6FF]'
                      : 'text-slate-300 hover:text-[#35B6FF]'
                  }`}
                >
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    viewBox="0 0 24 24"
                    aria-hidden
                  >
                    {tab.icon}
                  </svg>
                  <span className="text-[10px] font-bold leading-none">
                    {tab.label}
                  </span>
                </button>
              ))}
            </div>
          </nav>
        </>
      )}
      {/* HELP MENU — opened by the menu's Help item and by the
          triage step's help buttons (via the 'weezer:open-help'
          window event; see the listener above) */}
      {helpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div
            onClick={closeHelp}
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs transition-opacity"
          />

          <div className="relative w-full max-w-sm bg-white rounded-[28px] shadow-[0_14px_30px_rgba(12,18,32,0.08)] border border-slate-200 p-[22px] z-10">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 bg-[#0072CE] text-white rounded-lg flex items-center justify-center">
                  <FlyingWIcon className="w-4 h-4 text-white" />
                </div>
                <span className="text-xs font-black text-[#0C1220] uppercase tracking-wider">
                  Help
                </span>
              </div>

              <button
                onClick={closeHelp}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Close Help"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2 mt-4">
              <button
                onClick={replayTutorial}
                className="w-full flex items-center justify-between gap-3 px-4 py-[15px] rounded-2xl bg-white hover:bg-slate-100 border border-slate-200 shadow-[0_6px_14px_rgba(12,18,32,0.08)] text-left transition-colors cursor-pointer"
              >
                <span>
                  <span className="block text-sm font-black text-[#0C1220]">
                    Replay the deck tutorial
                  </span>
                  <span className="block text-xs font-medium text-slate-500 mt-0.5">
                    The eight-step tour of the deck, one more time.
                  </span>
                </span>
                <span className="text-[#0072CE] font-black text-sm">→</span>
              </button>

              <button
                onClick={() => {
                  setHelpOpen(false);
                  setBucketsOpen(true);
                }}
                className="w-full flex items-center justify-between gap-3 px-4 py-[15px] rounded-2xl bg-white hover:bg-slate-100 border border-slate-200 shadow-[0_6px_14px_rgba(12,18,32,0.08)] text-left transition-colors cursor-pointer"
              >
                <span>
                  <span className="block text-sm font-black text-[#0C1220]">
                    Bucket definitions
                  </span>
                  <span className="block text-xs font-medium text-slate-500 mt-0.5">
                    What Banger, Slaps, Mid, Skip and Trash mean.
                  </span>
                </span>
                <span className="text-[#0072CE] font-black text-sm">→</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BUCKET DEFINITIONS — the BucketGuide card in a sheet.
          The panel caps its own height in dvh and scrolls
          internally, so it can't become an iOS scroll trap. */}
      {bucketsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div
            onClick={closeBuckets}
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs transition-opacity"
          />

          <div className="relative w-full max-w-md max-h-[85dvh] overflow-y-auto bg-white rounded-[28px] shadow-[0_14px_30px_rgba(12,18,32,0.08)] border border-slate-200 z-10">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 sm:px-6 pt-4 pb-[17px] flex items-center justify-between rounded-t-[27px]">
              <span className="text-xs font-black text-[#0C1220] uppercase tracking-wider">
                The buckets
              </span>

              <button
                onClick={closeBuckets}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Close Bucket Definitions"
              >
                ✕
              </button>
            </div>

            <div className="p-4 sm:p-5">
              <BucketGuide />
            </div>
          </div>
        </div>
      )}

      {/* ACCOUNT & PROFILE DRAWER */}
      <WeezerAccountDrawer
        isOpen={accountDrawerOpen}
        onClose={closeAccountDrawer}
        userId={userId}
        userProfile={userProfile}
        onLogout={handleSignOut}
        onOpenOnboarding={() => navigateTo('login', 'signup')}
      />
    </div>
  );
}
