BEGIN;

-- NULL preserves legacy patterns; callers interpret it as free sizing.
ALTER TABLE public.knitting_patterns
  ADD COLUMN sizing_config jsonb,
  ADD CONSTRAINT knitting_patterns_sizing_config_check CHECK (
    sizing_config IS NULL OR (
      jsonb_typeof(sizing_config) = 'object'
      AND (
        NOT (sizing_config ? 'method')
        OR COALESCE(sizing_config->>'method' IN ('free', 'magic-ring', 'chain', 'flat'), false)
      )
    )
  );

COMMIT;
