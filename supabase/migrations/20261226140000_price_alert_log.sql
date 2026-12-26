-- Intraday Price-Move Alert Log
-- Tracks alerted (user_id, crop, mandi, price_date, last_alerted_modal) tuples
-- for exact deduplication, per-crop 2-hour cooldown, and baseline chaining.

CREATE TABLE IF NOT EXISTS public.price_alert_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  crop TEXT NOT NULL,
  mandi TEXT NOT NULL,
  market_display TEXT,
  price_date DATE NOT NULL,
  last_alerted_modal INTEGER NOT NULL CHECK (last_alerted_modal > 0),
  previous_modal INTEGER CHECK (previous_modal IS NULL OR previous_modal > 0),
  delta_rs INTEGER,
  delta_pct NUMERIC(6,2),
  notification_id UUID REFERENCES public.notification_history(id) ON DELETE SET NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, crop, mandi, price_date, last_alerted_modal)
);

CREATE INDEX IF NOT EXISTS price_alert_log_user_crop_mandi_sent_idx
  ON public.price_alert_log (user_id, crop, mandi, sent_at DESC);

CREATE INDEX IF NOT EXISTS price_alert_log_user_crop_sent_idx
  ON public.price_alert_log (user_id, crop, sent_at DESC);

GRANT ALL ON public.price_alert_log TO service_role;
GRANT SELECT ON public.price_alert_log TO authenticated;

ALTER TABLE public.price_alert_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read their price alert log" ON public.price_alert_log;
CREATE POLICY "Users can read their price alert log"
  ON public.price_alert_log
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Intraday Price-Move Watcher Schedule via pg_cron + pg_net (every 30 min during
-- active APMC auction hours: 08:30–18:30 IST = 03:00–13:00 UTC, Mon–Sat).
-- Leaves the existing morning digest cron in vercel.json (30 1 * * *) completely untouched.
--
-- Run manually in Supabase SQL Editor after enabling pg_cron & pg_net and replacing CRON_SECRET:
--
-- SELECT cron.schedule(
--   'marketmitra-intraday-price-alerts',
--   '*/30 3-13 * * 1-6',
--   $$
--   SELECT net.http_post(
--     url := 'https://www.marketmitra.app/api/notifications/run?job=intraday_price_alerts',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'Authorization', 'Bearer REPLACE_WITH_YOUR_CRON_SECRET'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );
