-- Deck funnel events (Dec 6, 2026): the Instant Sort
-- deck's start → payoff → widen → finish, plus its
-- widened-phase milestone cards, join app_events.
--
-- Why this exists: app_events' event vocabulary is a CHECK
-- constraint (20261107_app_events.sql), and the client's
-- tracker (app/lib/analytics.ts) now fires six more names —
-- deck_started, payoff_reached, deck_widened,
-- deck_completed, milestone_album_complete,
-- milestone_checkpoint. Until this runs, an insert of any
-- of them violates the constraint and errors — and the
-- tracker's deliberate failure posture turns that first
-- error into a disabled tracker for the rest of the
-- session, deck events and everything after them alike.
-- Run this BEFORE (or with) the ship that fires them.
-- Owner-run, like every migration here; the table itself
-- and its policies are unchanged.
--
-- The milestone split is the no-properties workaround:
-- the row schema carries no descriptor channel (the one
-- auxiliary column, card, is share-only), so WHICH album
-- completed or WHICH checkpoint was crossed is not
-- recorded — the two names count the two kinds, which is
-- the funnel question (how many fans reach milestones).
--
-- get_event_stats() is deliberately untouched: its
-- by_event block keeps the original six names, and the
-- deck funnel is read the way the owner reads it — SQL
-- over app_events, count(distinct visitor_id) per event.

alter table public.app_events
  drop constraint if exists app_events_event_check;

alter table public.app_events
  add constraint app_events_event_check check (event in (
    'session_start', 'sort_started', 'sort_completed',
    'share_initiated', 'game_started', 'game_completed',
    'deck_started', 'payoff_reached', 'deck_widened',
    'deck_completed', 'milestone_album_complete',
    'milestone_checkpoint'
  ));

-- Make PostgREST pick the change up immediately.
notify pgrst, 'reload schema';
