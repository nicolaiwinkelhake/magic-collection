-- ============================================================
-- Migration 051 – Doppelte Karten innerhalb eines Imports nicht verlieren
-- Ohne „Doppelte erhöhen“ galt eine Karte, die im selben Import zweimal
-- vorkam (z. B. in zwei Zeilen, die in verschiedenen Paketen landeten), beim
-- zweiten Paket als „schon vorhanden“ – die Exemplare fehlten danach.
-- Neu: p_job_started (Serverzeit des ersten Pakets). Wurde der vorhandene
-- Eintrag erst seit Importbeginn angelegt, wird die Menge erhöht.
-- Sonst unverändert gegenüber Migration 041.
-- ============================================================
drop function if exists public.import_cards_batch(text, jsonb, boolean, uuid);

create or replace function public.import_cards_batch(
  p_batch_key text,
  p_rows jsonb,
  p_allow_duplicates boolean,
  p_folder_id uuid,
  p_job_started timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_previous jsonb;
  v_row jsonb;
  v_existing_id uuid;
  v_status text;
  v_results jsonb := '[]'::jsonb;
  v_result jsonb;
  v_now timestamptz := now();
begin
  if v_user is null then
    raise exception 'Nicht angemeldet';
  end if;
  if p_folder_id is not null
     and not exists (select 1 from public.folders where id = p_folder_id and user_id = v_user) then
    raise exception 'Ordner nicht gefunden';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':' || p_batch_key, 0));

  select result into v_previous
    from public.import_batches
    where user_id = v_user and batch_key = p_batch_key;
  if found then
    return v_previous || jsonb_build_object('replayed', true);
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    select id into v_existing_id
      from public.cards
      where user_id = v_user
        and scryfall_id = (v_row->>'scryfall_id')::uuid
        and foil = (v_row->>'foil')::boolean
        and language = coalesce(upper(nullif(v_row->>'language', '')), 'EN')
      for update;

    if v_existing_id is null then
      insert into public.cards (
        user_id, scryfall_id, name, name_de, set_code, collector_number, image_url,
        mana_cost, cmc, type_line, colors, rarity, oracle_text,
        quantity, foil, language, price_eur, price_eur_foil, price_updated_at
      ) values (
        v_user,
        (v_row->>'scryfall_id')::uuid,
        v_row->>'name',
        v_row->>'name_de',
        v_row->>'set_code',
        v_row->>'collector_number',
        v_row->>'image_url',
        v_row->>'mana_cost',
        coalesce((v_row->>'cmc')::numeric, 0),
        v_row->>'type_line',
        coalesce(array(select jsonb_array_elements_text(v_row->'colors')), '{}'),
        v_row->>'rarity',
        v_row->>'oracle_text',
        greatest(1, (v_row->>'quantity')::int),
        (v_row->>'foil')::boolean,
        coalesce(upper(nullif(v_row->>'language', '')), 'EN'),
        (v_row->>'price_eur')::numeric,
        (v_row->>'price_eur_foil')::numeric,
        v_now
      )
      returning id into v_existing_id;
      v_status := 'imported';
    -- Mehrfach in DIESEM Import (Eintrag erst seit Importbeginn angelegt):
    -- Menge immer erhöhen – sonst gingen Exemplare verloren
    elsif p_allow_duplicates
       or (p_job_started is not null
           and (select created_at from public.cards where id = v_existing_id) >= p_job_started) then
      update public.cards
        set quantity = quantity + greatest(1, (v_row->>'quantity')::int),
            price_eur = (v_row->>'price_eur')::numeric,
            price_eur_foil = (v_row->>'price_eur_foil')::numeric,
            price_updated_at = v_now,
            name_de = coalesce(name_de, v_row->>'name_de')
        where id = v_existing_id;
      v_status := 'updated';
    else
      v_status := 'skipped';
    end if;

    if p_folder_id is not null then
      insert into public.folder_entries (user_id, folder_id, card_id)
        values (v_user, p_folder_id, v_existing_id)
        on conflict do nothing;
    end if;

    if v_status <> 'skipped' then
      insert into public.card_price_history (scryfall_id, captured_on, price_eur, price_eur_foil)
      values ((v_row->>'scryfall_id')::uuid, current_date,
              (v_row->>'price_eur')::numeric, (v_row->>'price_eur_foil')::numeric)
      on conflict (scryfall_id, captured_on)
      do update set price_eur = excluded.price_eur,
                    price_eur_foil = excluded.price_eur_foil;
    end if;

    v_results := v_results || jsonb_build_object('i', v_row->'i', 'status', v_status);
    v_existing_id := null;
  end loop;

  v_result := jsonb_build_object('rows', v_results, 'created_at', v_now);
  insert into public.import_batches (user_id, batch_key, result)
  values (v_user, p_batch_key, v_result);

  perform public.snapshot_collection_value();

  return v_result;
end;
$$;
revoke all on function public.import_cards_batch(text, jsonb, boolean, uuid, timestamptz) from public, anon;
grant execute on function public.import_cards_batch(text, jsonb, boolean, uuid, timestamptz) to authenticated;

