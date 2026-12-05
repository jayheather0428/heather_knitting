ALTER TABLE public.knitting_patterns
  ADD COLUMN stitch_glossary text
  CHECK (char_length(stitch_glossary) BETWEEN 1 AND 4000 AND stitch_glossary ~ '[^[:space:]]');
