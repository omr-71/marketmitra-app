-- ============================================================================
-- MarketMitra: All-India Farmer Schemes, Daily Live Sync & Deduped Push Tables
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.farmer_schemes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  level text NOT NULL CHECK (level IN ('central', 'state')),
  state_code text NOT NULL DEFAULT 'IN',
  category text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'seasonal', 'new', 'archived')),
  title_en text NOT NULL,
  title_mr text NOT NULL,
  title_hi text NOT NULL,
  short_title_en text NOT NULL,
  short_title_mr text NOT NULL,
  short_title_hi text NOT NULL,
  benefit_headline_en text NOT NULL,
  benefit_headline_mr text NOT NULL,
  benefit_headline_hi text NOT NULL,
  summary_en text NOT NULL,
  summary_mr text NOT NULL,
  summary_hi text NOT NULL,
  who_eligible_en jsonb NOT NULL DEFAULT '[]'::jsonb,
  who_eligible_mr jsonb NOT NULL DEFAULT '[]'::jsonb,
  who_eligible_hi jsonb NOT NULL DEFAULT '[]'::jsonb,
  who_excluded_en jsonb NOT NULL DEFAULT '[]'::jsonb,
  who_excluded_mr jsonb NOT NULL DEFAULT '[]'::jsonb,
  who_excluded_hi jsonb NOT NULL DEFAULT '[]'::jsonb,
  documents_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  apply_steps_en jsonb NOT NULL DEFAULT '[]'::jsonb,
  apply_steps_mr jsonb NOT NULL DEFAULT '[]'::jsonb,
  apply_steps_hi jsonb NOT NULL DEFAULT '[]'::jsonb,
  faqs_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  deadline_text_en text NOT NULL DEFAULT 'Open year-round',
  deadline_text_mr text NOT NULL DEFAULT 'वर्षभर अर्ज सुरू',
  deadline_text_hi text NOT NULL DEFAULT 'साल भर आवेदन खुला',
  apply_mode_en text NOT NULL DEFAULT 'Online / CSC',
  apply_mode_mr text NOT NULL DEFAULT 'ऑनलाइन / CSC',
  apply_mode_hi text NOT NULL DEFAULT 'ऑनलाइन / CSC',
  portal_url text NOT NULL,
  app_name text,
  helpline text,
  source_name text NOT NULL,
  source_url text NOT NULL,
  related_slugs text[] NOT NULL DEFAULT '{}'::text[],
  content_hash text NOT NULL,
  verified_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_farmer_schemes_level_state
  ON public.farmer_schemes (level, state_code, status);

CREATE INDEX IF NOT EXISTS idx_farmer_schemes_category
  ON public.farmer_schemes (category, status);

CREATE INDEX IF NOT EXISTS idx_farmer_schemes_published_at
  ON public.farmer_schemes (published_at DESC);

-- Staging queue for daily automated official announcements (never shown directly to farmers before review)
CREATE TABLE IF NOT EXISTS public.scheme_sync_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('pib_rss', 'data_gov', 'portal_watch')),
  canonical_key text NOT NULL UNIQUE,
  raw_title text NOT NULL,
  raw_url text NOT NULL,
  raw_summary text NOT NULL DEFAULT '',
  detected_state text NOT NULL DEFAULT 'IN',
  draft_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  review_status text NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  published_scheme_id uuid REFERENCES public.farmer_schemes (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scheme_sync_candidates_status_created
  ON public.scheme_sync_candidates (review_status, created_at DESC);

-- Telemetry for daily automated sync runs
CREATE TABLE IF NOT EXISTS public.scheme_sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  sources_checked integer NOT NULL DEFAULT 0,
  candidates_found integer NOT NULL DEFAULT 0,
  portals_checked integer NOT NULL DEFAULT 0,
  seeded_count integer NOT NULL DEFAULT 0,
  auto_published_count integer NOT NULL DEFAULT 0,
  pushes_sent_count integer NOT NULL DEFAULT 0,
  summary_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  errors_json jsonb NOT NULL DEFAULT '[]'::jsonb
);

ALTER TABLE public.scheme_sync_runs
  ADD COLUMN IF NOT EXISTS seeded_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS auto_published_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pushes_sent_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS summary_json jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_scheme_sync_runs_started_at
  ON public.scheme_sync_runs (started_at DESC);

-- Mathematically guarantees zero duplicate push notifications per scheme & event type
CREATE TABLE IF NOT EXISTS public.scheme_notifications_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id uuid NOT NULL REFERENCES public.farmer_schemes (id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('new_scheme', 'major_update', 'deadline_alert')),
  sent_count integer NOT NULL DEFAULT 0,
  sent_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_scheme_notifications_scheme_event UNIQUE (scheme_id, event_type)
);

-- Authenticated user saved/bookmarked schemes
CREATE TABLE IF NOT EXISTS public.user_saved_schemes (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  scheme_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, scheme_id)
);

CREATE INDEX IF NOT EXISTS idx_user_saved_schemes_user_created
  ON public.user_saved_schemes (user_id, created_at DESC);

-- Auto-update updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_farmer_schemes_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_farmer_schemes_updated_at ON public.farmer_schemes;
CREATE TRIGGER trg_farmer_schemes_updated_at
  BEFORE UPDATE ON public.farmer_schemes
  FOR EACH ROW EXECUTE FUNCTION public.set_farmer_schemes_updated_at();

DROP TRIGGER IF EXISTS trg_scheme_sync_candidates_updated_at ON public.scheme_sync_candidates;
CREATE TRIGGER trg_scheme_sync_candidates_updated_at
  BEFORE UPDATE ON public.scheme_sync_candidates
  FOR EACH ROW EXECUTE FUNCTION public.set_farmer_schemes_updated_at();

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================

ALTER TABLE public.farmer_schemes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheme_sync_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheme_sync_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheme_notifications_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_saved_schemes ENABLE ROW LEVEL SECURITY;

-- farmer_schemes: Public read for published schemes; admin-only write
DROP POLICY IF EXISTS "Public can read published farmer schemes" ON public.farmer_schemes;
CREATE POLICY "Public can read published farmer schemes"
  ON public.farmer_schemes
  FOR SELECT
  USING (status <> 'archived' OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can manage farmer schemes" ON public.farmer_schemes;
CREATE POLICY "Admins can manage farmer schemes"
  ON public.farmer_schemes
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- scheme_sync_candidates: Admin-only read/write
DROP POLICY IF EXISTS "Admins can manage scheme sync candidates" ON public.scheme_sync_candidates;
CREATE POLICY "Admins can manage scheme sync candidates"
  ON public.scheme_sync_candidates
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- scheme_sync_runs: Public read of latest sync timestamp only via server function; admin-only direct table access
DROP POLICY IF EXISTS "Admins can manage scheme sync runs" ON public.scheme_sync_runs;
CREATE POLICY "Admins can manage scheme sync runs"
  ON public.scheme_sync_runs
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- scheme_notifications_log: Admin-only
DROP POLICY IF EXISTS "Admins can manage scheme notifications log" ON public.scheme_notifications_log;
CREATE POLICY "Admins can manage scheme notifications log"
  ON public.scheme_notifications_log
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- user_saved_schemes: Authenticated user owns their bookmarks
DROP POLICY IF EXISTS "Users can view their saved schemes" ON public.user_saved_schemes;
CREATE POLICY "Users can view their saved schemes"
  ON public.user_saved_schemes
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can save schemes" ON public.user_saved_schemes;
CREATE POLICY "Users can save schemes"
  ON public.user_saved_schemes
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can remove their saved schemes" ON public.user_saved_schemes;
CREATE POLICY "Users can remove their saved schemes"
  ON public.user_saved_schemes
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- ============================================================================
-- Optional Daily Schedule via pg_cron + pg_net (06:00 IST = 00:30 UTC daily)
-- Run manually in Supabase SQL Editor after enabling pg_cron & pg_net and
-- setting your real CRON_SECRET:
--
-- SELECT cron.schedule(
--   'marketmitra-daily-scheme-sync',
--   '30 0 * * *',
--   $$
--   SELECT net.http_post(
--     url := 'https://www.marketmitra.app/api/schemes/sync',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'Authorization', 'Bearer REPLACE_WITH_YOUR_CRON_SECRET'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );
-- ============================================================================
