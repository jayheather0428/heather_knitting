BEGIN;

ALTER TABLE public.knitting_patterns
  ADD COLUMN base_yarn_weight_g numeric(8,2)
    CHECK (base_yarn_weight_g BETWEEN 0.01 AND 100000);

ALTER TABLE public.knitting_pattern_steps
  ADD COLUMN rounds jsonb
    CHECK (jsonb_typeof(rounds) = 'array' AND jsonb_array_length(rounds) <= 100),
  ADD COLUMN general_description text;

-- Extract only unambiguous round lines; keep all other lines as general text.
WITH lines AS (
  SELECT s.pattern_id, s.position, l.ordinality, l.line,
    regexp_match(l.line,
      '^[[:space:]]*([-*][[:space:]]+)?(\*\*)?([0-9]+([[:space:]]*[~–-][[:space:]]*[0-9]+)?단)(\*\*)?([[:space:]]*[:：.][[:space:]]*|[[:space:]]+)([^[:space:]].*)$') AS parts
  FROM public.knitting_pattern_steps s
  CROSS JOIN LATERAL regexp_split_to_table(s.description, E'\r?\n') WITH ORDINALITY AS l(line, ordinality)
  WHERE s.rounds IS NULL AND l.line ~ '[^[:space:]]'
), numbered AS (
  SELECT *, regexp_match(parts[3], '^([0-9]+)([[:space:]]*[~–-][[:space:]]*([0-9]+))?단$') AS numbers
  FROM lines
), checked AS (
  SELECT *, CASE WHEN length(numbers[1]) <= 3 AND (numbers[3] IS NULL OR length(numbers[3]) <= 3)
    THEN numbers[1]::integer END AS first_round,
    CASE WHEN length(numbers[1]) <= 3 AND (numbers[3] IS NULL OR length(numbers[3]) <= 3)
    THEN COALESCE(numbers[3], numbers[1])::integer END AS last_round
  FROM numbered
), marked AS (
  SELECT *, COALESCE(parts IS NOT NULL AND first_round > 0 AND last_round >= first_round, false) AS valid
  FROM checked
), eligible AS (
  SELECT pattern_id, position FROM checked
  WHERE parts IS NOT NULL AND first_round > 0 AND last_round >= first_round
  GROUP BY pattern_id, position HAVING sum(last_round - first_round + 1) <= 100
), general AS (
  SELECT pattern_id, position, string_agg(line, E'\n' ORDER BY ordinality) AS description
  FROM marked WHERE NOT valid GROUP BY pattern_id, position
), parsed AS (
  SELECT c.pattern_id, c.position,
    jsonb_agg(jsonb_build_object(
      'label', n.round_number::text || '단',
      'description', btrim(c.parts[7]),
      'color', NULL
    ) ORDER BY c.ordinality, n.round_number) AS rounds
  FROM marked c
  JOIN eligible e USING (pattern_id, position)
  CROSS JOIN LATERAL generate_series(c.first_round, c.last_round) AS n(round_number)
  WHERE c.valid
  GROUP BY c.pattern_id, c.position
)
UPDATE public.knitting_pattern_steps s
SET rounds = parsed.rounds, general_description = general.description
FROM parsed LEFT JOIN general USING (pattern_id, position)
WHERE s.pattern_id = parsed.pattern_id AND s.position = parsed.position AND s.rounds IS NULL;

-- Preserve all text for steps that could not safely be separated or expanded.
UPDATE public.knitting_pattern_steps
SET general_description = description
WHERE rounds IS NULL AND general_description IS NULL;

COMMIT;
