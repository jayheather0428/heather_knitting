ALTER TABLE public.knitting_patterns
  ADD COLUMN hook_size_mm numeric(4,2) CHECK (hook_size_mm BETWEEN 0.5 AND 30),
  ADD COLUMN base_stitch_count integer CHECK (base_stitch_count BETWEEN 1 AND 10000),
  ADD COLUMN gauge_stitches_per_10cm numeric(5,2) CHECK (gauge_stitches_per_10cm BETWEEN 1 AND 200);
