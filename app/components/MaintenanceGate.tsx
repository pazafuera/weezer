'use client';

/**
 * MAINTENANCE GATE (Dec 12, 2026) — the whole-site cover for
 * the days the backend itself is down.
 *
 * WHY: when the Supabase project is restricted (egress quota
 * blown, service suspended until the billing-cycle reset),
 * EVERY data call fails and the raw backend error text leaks
 * into the UI — the sign-in form printed Supabase's "Service
 * for this project is restricted due to the following
 * violations: exceed_egress_quota..." verbatim. There is no
 * version of the app that works in that state, so instead of
 * a broken app with jargon errors, the site shows one
 * friendly maintenance screen until service is back.
 *
 * HOW IT DECIDES: on mount the gate runs ONE probe — the
 * get_community_stats() RPC the boot itself already makes
 * (WeezerContext's refreshCommunityData) — and reads the
 * error. Only the restriction signature closes the gate:
 * the error message naming the egress quota, the violations
 * restriction, or spend caps. EVERY other outcome opens it:
 * success, obviously, but also a network failure, a timeout,
 * a missing function — anything transient or unrelated must
 * never take the site down, so the gate fails OPEN. While
 * the probe is in flight the children render as usual, which
 * on the main page is the app's own boot loading state — the
 * maintenance screen never flashes on a healthy load.
 *
 * SELF-HEALING: "Try again" re-runs the probe; when the
 * restriction is gone it reloads the page and the app boots
 * normally. The Dec 13 quota reset therefore brings the site
 * back with no deploy and no one flipping a switch.
 *
 * MANUAL OVERRIDE: NEXT_PUBLIC_MAINTENANCE_MODE=on closes
 * the gate regardless of the probe (planned downtime). Any
 * other value — or the variable unset — is probe-driven.
 *
 * PLACEMENT: the gate wraps the WeezerProvider in the root
 * layout, so one gate covers every route and, when closed,
 * the app (provider, boot, and all) never mounts at all —
 * no failing calls fire behind the screen.
 */
import React, { useEffect, useState } from 'react';
import { supabase } from '@/utils/supabase';
import { FlyingWIcon } from './SharedUI';

const FORCED = process.env.NEXT_PUBLIC_MAINTENANCE_MODE === 'on';

/** The restriction signature, matched against the error's
 *  message. These are the phrases Supabase's own restriction
 *  response carries (the egress-quota violation is the one
 *  this gate was built for). */
const RESTRICTION_MARKERS = [
  'exceed_egress_quota',
  'restricted due to the following violations',
  'spend caps',
];

function isServiceRestriction(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const message = (error as { message?: unknown }).message;
  if (typeof message !== 'string') return false;
  return RESTRICTION_MARKERS.some((marker) => message.includes(marker));
}

/**
 * The probe: one get_community_stats() call — the same RPC
 * the boot already makes, so it exercises the data service
 * exactly the way the app does. True ONLY on the restriction
 * signature; a thrown error (offline, DNS, abort) is read
 * for the same signature and otherwise counts as open.
 */
async function probeServiceRestricted(): Promise<boolean> {
  try {
    const { error } = await supabase.rpc('get_community_stats');
    return isServiceRestriction(error);
  } catch (err) {
    return isServiceRestriction(err);
  }
}

type GateStatus = 'probing' | 'open' | 'down';

export default function MaintenanceGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const [status, setStatus] = useState<GateStatus>(
    FORCED ? 'down' : 'probing'
  );
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (FORCED) return;
    let cancelled = false;
    probeServiceRestricted().then((restricted) => {
      if (!cancelled) setStatus(restricted ? 'down' : 'open');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleTryAgain = async () => {
    if (retrying) return;
    setRetrying(true);
    // Under the manual override the probe cannot open the
    // gate — only the env var coming off can.
    const restricted = FORCED ? true : await probeServiceRestricted();
    if (!restricted) {
      window.location.reload();
      return;
    }
    setRetrying(false);
  };

  if (status === 'down') {
    return (
      <MaintenanceScreen retrying={retrying} onTryAgain={handleTryAgain} />
    );
  }
  // 'probing' and 'open' render the app untouched: during the
  // probe the app's own loading state is what a visitor sees,
  // exactly as on any normal load.
  return <>{children}</>;
}

function MaintenanceScreen({
  retrying,
  onTryAgain,
}: {
  retrying: boolean;
  onTryAgain: () => void;
}) {
  return (
    <div
      className="min-h-screen bg-[#E9F4FC] font-sans text-slate-900 flex items-center justify-center p-4 selection:bg-[#FFC72C] selection:text-slate-950"
      style={{
        backgroundImage:
          'radial-gradient(rgba(0,114,206,0.10) 1.2px, transparent 1.3px)',
        backgroundSize: '22px 22px',
      }}
    >
      <div className="w-full max-w-md bg-white rounded-2xl shadow-[0_14px_30px_rgba(12,18,32,0.08)] px-6 py-10 sm:px-10 text-center">
        <div className="flex justify-center mb-6">
          <FlyingWIcon className="w-20 h-11 text-[#0072CE]" />
        </div>
        <h1 className="text-3xl font-black text-slate-950 mb-3">
          Taking a short break.
        </h1>
        <p className="text-slate-600 font-medium leading-relaxed mb-8">
          The site hit a data limit on our end. Your rankings are saved and
          safe — check back soon.
        </p>
        <button
          type="button"
          onClick={onTryAgain}
          disabled={retrying}
          className="w-full bg-[#FFC72C] text-slate-950 font-black text-lg py-4 rounded-[14px] shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center disabled:opacity-60 disabled:cursor-wait"
        >
          {retrying ? 'Checking…' : 'Try again'}
        </button>
      </div>
    </div>
  );
}
