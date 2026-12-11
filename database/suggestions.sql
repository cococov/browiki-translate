BEGIN;
CREATE TABLE IF NOT EXISTS wiki_accounts (
  id text PRIMARY KEY,
  name text NOT NULL,
  blocked_until timestamptz
);
CREATE TABLE IF NOT EXISTS wiki_sessions (
  digest text PRIMARY KEY,
  author_id text NOT NULL REFERENCES wiki_accounts,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS wiki_challenges (
  digest text PRIMARY KEY,
  return_to text,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS wiki_limits (
  bucket text PRIMARY KEY,
  attempts integer NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS wiki_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id text NOT NULL REFERENCES wiki_accounts,
  request_id uuid NOT NULL,
  article_id integer NOT NULL,
  locale text NOT NULL CHECK (locale IN ('es','en')),
  revision integer NOT NULL,
  fingerprint text NOT NULL,
  section integer NOT NULL,
  label text NOT NULL,
  changes jsonb NOT NULL,
  summary text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','accepted','rejected','outdated','published')),
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (author_id, request_id)
);
CREATE INDEX IF NOT EXISTS wiki_queue ON wiki_suggestions (status, created_at DESC);
CREATE INDEX IF NOT EXISTS wiki_author ON wiki_suggestions (author_id, created_at DESC);
CREATE TABLE IF NOT EXISTS wiki_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id text NOT NULL,
  author_id text NOT NULL REFERENCES wiki_accounts,
  proposal_id uuid REFERENCES wiki_suggestions,
  action text NOT NULL,
  reason text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  until_date timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wiki_history ON wiki_events (author_id, created_at DESC);
COMMIT;
