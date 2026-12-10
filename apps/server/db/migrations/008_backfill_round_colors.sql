BEGIN;

-- Only rebuild rows that still have migration 007's exact derived values (or
-- its untouched NULL state). This protects subsequently edited structured data.
WITH source_lines AS (
  SELECT s.pattern_id, s.position, l.ordinality, l.line
  FROM public.knitting_pattern_steps s
  CROSS JOIN LATERAL regexp_split_to_table(s.description, E'\r?\n') WITH ORDINALITY AS l(line, ordinality)
  WHERE l.line ~ '[^[:space:]]'
), candidates AS (
  SELECT *, lead(line) OVER (PARTITION BY pattern_id, position ORDER BY ordinality) AS next_line,
    lead(ordinality) OVER (PARTITION BY pattern_id, position ORDER BY ordinality) AS next_ordinality
  FROM source_lines
), headings AS (
  SELECT *, COALESCE(
    line ~ '^[[:space:]]*([-*•·][[:space:]]+)?(\*\*)?((?:제[[:space:]]*)?[0-9]+([[:space:]]*[~–～-][[:space:]]*[0-9]+)?[[:space:]]*단)(\*\*)?[[:space:]]*[(（][[:space:]]*[^[:space:]0-9()（）][^()（）]*[)）][[:space:]]*[:：.][[:space:]]*$'
    AND next_ordinality = ordinality + 1
    AND next_line !~ '^[[:space:]]*([-*•·#]|[【\[（(]|(?:제[[:space:]]*)?[0-9]+[[:space:]]*(?:[~–～-][[:space:]]*[0-9]+[[:space:]]*)?단|[^[:space:]].*[:：][[:space:]]*$)', false) AS consume_next
  FROM candidates
), lines AS (
  SELECT pattern_id, position, ordinality, line, consume_next,
    regexp_match(line, '^[[:space:]]*([-*][[:space:]]+)?(\*\*)?([0-9]+([[:space:]]*[~–-][[:space:]]*[0-9]+)?단)(\*\*)?([[:space:]]*[:：.][[:space:]]*|[[:space:]]+)([^[:space:]].*)$') AS old_parts,
    regexp_match(CASE WHEN consume_next THEN line || ' ' || next_line ELSE line END, '^[[:space:]]*([-*•·][[:space:]]+)?(\*\*)?((?:제[[:space:]]*)?[0-9]+([[:space:]]*[~–～-][[:space:]]*[0-9]+)?[[:space:]]*단)(\*\*)?[[:space:]]*[(（]([[:space:]]*[^[:space:]0-9()（）][^()（）]*[^[:space:]()（）]*|[^[:space:]0-9()（）])[)）]([[:space:]]*[:：.][[:space:]]*|[[:space:]]+)([^[:space:]].*)$') AS color_parts
  FROM headings
), numbered AS (
  SELECT *, regexp_match(COALESCE(color_parts[3], old_parts[3]), '^(?:제[[:space:]]*)?([0-9]+)([[:space:]]*[~–～-][[:space:]]*([0-9]+))?[[:space:]]*단$') AS numbers
  FROM lines
), checked AS (
  SELECT *, CASE WHEN length(numbers[1]) <= 3 AND (numbers[3] IS NULL OR length(numbers[3]) <= 3) THEN numbers[1]::integer END AS first_round,
    CASE WHEN length(numbers[1]) <= 3 AND (numbers[3] IS NULL OR length(numbers[3]) <= 3) THEN COALESCE(numbers[3], numbers[1])::integer END AS last_round
  FROM numbered
), marked AS (
  SELECT *, COALESCE(first_round > 0 AND last_round >= first_round, false) AS valid
  FROM checked
), marked_consumed AS (
  SELECT *, COALESCE(lag(consume_next AND valid AND color_parts IS NOT NULL) OVER (PARTITION BY pattern_id, position ORDER BY ordinality), false) AS consumed
  FROM marked
), derived AS (
  SELECT pattern_id, position,
    sum(last_round - first_round + 1) FILTER (WHERE valid AND old_parts IS NOT NULL) AS old_count,
    sum(last_round - first_round + 1) FILTER (WHERE valid) AS new_count,
    string_agg(line, E'\n' ORDER BY ordinality) FILTER (WHERE NOT (valid AND old_parts IS NOT NULL)) AS old_general,
    string_agg(line, E'\n' ORDER BY ordinality) FILTER (WHERE NOT valid AND NOT consumed) AS new_general,
    bool_or(valid AND color_parts IS NOT NULL) AS has_color
  FROM marked_consumed GROUP BY pattern_id, position
), expanded AS (
  SELECT m.pattern_id, m.position,
    jsonb_agg(jsonb_build_object('label', n::text || '단', 'description', btrim(m.old_parts[7]), 'color', NULL) ORDER BY m.ordinality, n)
      FILTER (WHERE m.old_parts IS NOT NULL) AS old_rounds,
    jsonb_agg(jsonb_build_object('label', n::text || '단', 'description', btrim(COALESCE(m.color_parts[8], m.old_parts[7])), 'color', btrim(m.color_parts[6])) ORDER BY m.ordinality, n) AS new_rounds
  FROM marked_consumed m
  JOIN derived d USING (pattern_id, position)
  CROSS JOIN LATERAL generate_series(m.first_round, m.last_round) AS n
  WHERE m.valid AND d.new_count <= 100
  GROUP BY m.pattern_id, m.position
)
UPDATE public.knitting_pattern_steps s
SET rounds = e.new_rounds, general_description = d.new_general
FROM derived d JOIN expanded e USING (pattern_id, position)
WHERE s.pattern_id = d.pattern_id AND s.position = d.position AND d.has_color
  AND ((d.old_count BETWEEN 1 AND 100 AND s.rounds = e.old_rounds AND s.general_description IS NOT DISTINCT FROM d.old_general)
    OR ((d.old_count IS NULL OR d.old_count > 100) AND s.rounds IS NULL AND (s.general_description IS NULL OR s.general_description = s.description)));

COMMIT;
