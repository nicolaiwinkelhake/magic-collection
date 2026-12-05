-- ============================================================
-- Migration 054 – Katalog: Farbfilter „Farblos“
-- p_colors = '{C}' findet Karten ohne Farbe (colors leer). Sonst unverändert:
-- die Bedingung in catalog_browse wird gezielt ersetzt.
-- ============================================================
do $mig$
declare v_def text := pg_get_functiondef('public.catalog_browse'::regproc);
  v_old text := 'and (coalesce(cardinality(p_colors), 0) = 0 or (b.colors @> p_colors and coalesce(cardinality(b.colors), 0) = cardinality(p_colors)))';
  v_new text := 'and (coalesce(cardinality(p_colors), 0) = 0 or (p_colors = ''{C}''::text[] and coalesce(cardinality(b.colors), 0) = 0) or (b.colors @> p_colors and coalesce(cardinality(b.colors), 0) = cardinality(p_colors)))';
begin
  if position(v_new in v_def) > 0 then return; end if;
  if position(v_old in v_def) = 0 then raise exception 'catalog_browse: Farbbedingung nicht gefunden'; end if;
  execute replace(v_def, v_old, v_new);
end
$mig$;
