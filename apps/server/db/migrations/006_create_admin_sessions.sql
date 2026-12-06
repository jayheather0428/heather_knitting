BEGIN;

CREATE TABLE public.heather_admin_credentials (
  singleton boolean PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  password_hash text NOT NULL CHECK (password_hash ~ '^[0-9a-f]{32}:[0-9a-f]{128}$')
);

CREATE TABLE public.heather_admin_sessions (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL
);

CREATE TABLE public.heather_admin_login_attempts (
  client_key text PRIMARY KEY CHECK (client_key ~ '^[0-9a-f]{64}$'),
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 9),
  expires_at timestamptz NOT NULL
);

COMMIT;
