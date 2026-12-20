-- All-India Market Prices Sync & Rolling 14-Day Lookup Optimization
-- Additive & idempotent: existing reads/writes continue working seamlessly even before/after applying.

ALTER TABLE public.market_prices
  ADD COLUMN IF NOT EXISTS arrivals numeric,
  ADD COLUMN IF NOT EXISTS canonical_crop text,
  ADD COLUMN IF NOT EXISTS canonical_market text,
  ADD COLUMN IF NOT EXISTS canonical_variety text,
  ADD COLUMN IF NOT EXISTS source text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS market_prices_arrival_date_idx
  ON public.market_prices (arrival_date DESC);

CREATE INDEX IF NOT EXISTS market_prices_commodity_date_idx
  ON public.market_prices (commodity, arrival_date DESC);

CREATE INDEX IF NOT EXISTS market_prices_canonical_crop_date_idx
  ON public.market_prices (canonical_crop, arrival_date DESC);

CREATE INDEX IF NOT EXISTS market_prices_state_date_idx
  ON public.market_prices (state, arrival_date DESC);

CREATE TABLE IF NOT EXISTS public.market_sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  status text NOT NULL DEFAULT 'running',
  fetched_rows integer NOT NULL DEFAULT 0,
  persisted_rows integer NOT NULL DEFAULT 0,
  distinct_markets integer NOT NULL DEFAULT 0,
  states_covered integer NOT NULL DEFAULT 0,
  crops_covered integer NOT NULL DEFAULT 0,
  latest_arrival_date date,
  duration_ms integer,
  errors jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS market_sync_runs_started_at_idx
  ON public.market_sync_runs (started_at DESC);

GRANT ALL ON public.market_sync_runs TO service_role;
GRANT SELECT ON public.market_sync_runs TO authenticated;

ALTER TABLE public.market_sync_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read market sync runs" ON public.market_sync_runs;
CREATE POLICY "Admins can read market sync runs"
  ON public.market_sync_runs
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));
