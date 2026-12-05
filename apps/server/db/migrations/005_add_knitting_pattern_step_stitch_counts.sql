ALTER TABLE public.knitting_pattern_steps
  ADD COLUMN stitch_count integer CHECK (stitch_count BETWEEN 1 AND 10000);
