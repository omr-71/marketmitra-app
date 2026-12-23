-- Optional, non-breaking migration for Mitra Link Live Trip & Two-Way Navigation.
--
-- The app works out-of-the-box WITHOUT running this migration:
--   - Trip phase, active sharing flag, work start timestamp, farm gate waypoint,
--     and last-known coordinates persist in the existing `link_matches.reason`
--     column using a compact `[trip:{...}]` envelope.
--   - Live coordinates & quick pings stream ephemerally via match-scoped Supabase
--     Realtime broadcast channels (`link-trip:<matchId>`) authenticated by a
--     server-issued HMAC trip token.
--   - The existing `link_matches.status` CHECK constraint is left untouched.
--
-- Run this optional migration only if you want:
--   1. Dedicated table storage for two-way live trip state / farm gate waypoints.
--   2. Strict Supabase Private Realtime channel RLS policies (`private: true`).

CREATE TABLE IF NOT EXISTS public.link_trip_sessions (
  match_id uuid PRIMARY KEY REFERENCES public.link_matches(id) ON DELETE CASCADE,
  phase text NOT NULL DEFAULT 'accepted'
    CHECK (phase IN ('accepted', 'on_the_way', 'arrived', 'working', 'completed', 'cancelled')),
  sharing_active boolean NOT NULL DEFAULT false,
  work_started_at timestamptz,
  origin_lat double precision,
  origin_lng double precision,
  dest_lat double precision,
  dest_lng double precision,
  dest_label text,
  last_lat double precision,
  last_lng double precision,
  last_heading double precision,
  last_speed_mps double precision,
  last_ping_at timestamptz,
  farmer_lat double precision,
  farmer_lng double precision,
  farmer_ping_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.link_trip_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants can view their live trip session" ON public.link_trip_sessions;
CREATE POLICY "Participants can view their live trip session"
  ON public.link_trip_sessions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.link_matches m
      WHERE m.id = link_trip_sessions.match_id
        AND (m.requester_id = auth.uid() OR m.provider_id = auth.uid())
        AND m.status IN ('accepted', 'scheduled', 'in_progress')
    )
  );

DROP POLICY IF EXISTS "Participants can update their live trip session" ON public.link_trip_sessions;
CREATE POLICY "Participants can update their live trip session"
  ON public.link_trip_sessions FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.link_matches m
      WHERE m.id = link_trip_sessions.match_id
        AND (m.requester_id = auth.uid() OR m.provider_id = auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.link_matches m
      WHERE m.id = link_trip_sessions.match_id
        AND (m.requester_id = auth.uid() OR m.provider_id = auth.uid())
    )
  );

GRANT SELECT, UPDATE ON public.link_trip_sessions TO authenticated;
GRANT ALL ON public.link_trip_sessions TO service_role;
