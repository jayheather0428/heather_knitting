ALTER TABLE public.knitting_pattern_steps
  ADD COLUMN title text CHECK (title ~ '[^[:space:]]');
