BEGIN;

CREATE TABLE public.knitting_patterns (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title text NOT NULL CHECK (title ~ '[^[:space:]]'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.knitting_pattern_steps (
  pattern_id bigint NOT NULL REFERENCES public.knitting_patterns (id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position > 0),
  description text NOT NULL CHECK (description ~ '[^[:space:]]'),
  PRIMARY KEY (pattern_id, position)
);

CREATE TABLE public.knitting_pattern_materials (
  pattern_id bigint NOT NULL REFERENCES public.knitting_patterns (id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position > 0),
  name text NOT NULL CHECK (name ~ '[^[:space:]]'),
  details text,
  PRIMARY KEY (pattern_id, position)
);

CREATE TABLE public.knitting_pattern_images (
  pattern_id bigint NOT NULL REFERENCES public.knitting_patterns (id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position > 0),
  blob_path text NOT NULL CHECK (blob_path ~ '[^[:space:]]'),
  PRIMARY KEY (pattern_id, position)
);

COMMIT;
