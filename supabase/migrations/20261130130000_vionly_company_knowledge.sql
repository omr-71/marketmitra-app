-- Separate backend knowledge store for official viONLY AI company website intelligence.
-- Kept completely isolated from MarketMitra agricultural tables.

CREATE TABLE IF NOT EXISTS public.company_knowledge_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_origin text NOT NULL,
  source_url text NOT NULL UNIQUE,
  route_path text NOT NULL,
  page_type text NOT NULL DEFAULT 'other',
  title text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  extracted_text text NOT NULL DEFAULT '',
  structured_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  image_urls text[] NOT NULL DEFAULT '{}'::text[],
  links text[] NOT NULL DEFAULT '{}'::text[],
  content_hash text NOT NULL,
  http_status integer NOT NULL DEFAULT 200,
  last_fetched_at timestamptz NOT NULL DEFAULT now(),
  last_changed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_company_knowledge_pages_origin
  ON public.company_knowledge_pages (source_origin);

CREATE INDEX IF NOT EXISTS idx_company_knowledge_pages_type
  ON public.company_knowledge_pages (page_type);

CREATE TABLE IF NOT EXISTS public.company_knowledge_snapshots (
  source_origin text PRIMARY KEY,
  snapshot jsonb NOT NULL,
  content_hash text NOT NULL,
  sync_status text NOT NULL DEFAULT 'synced',
  last_synced_at timestamptz NOT NULL DEFAULT now(),
  last_successful_sync_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.company_knowledge_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_knowledge_snapshots ENABLE ROW LEVEL SECURITY;

-- Service-role only by default (no public/anon write policies).
-- Server-side Mitra AI and sync routes access these tables via supabaseAdmin.
