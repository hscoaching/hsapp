-- Blocs cardio : les copies de programme côté serveur gardent la colonne program_exercises.cardio.
-- copy_program_to (appelée par give_program et session_send_to_client), transfer_to_client
-- (branche « move » avec copie et branche « copy ») et copy_history_to_me copiaient les lignes
-- avec une liste de colonnes explicite sans cardio : un bloc cardio arrivait chez le client avec cardio = null.
-- Seul changement : « cardio » ajouté à la liste de colonnes de l'insert et au select de chaque copie.
-- Le reste de chaque définition est identique octet pour octet à pg_get_functiondef (live, 2026-12-01),
-- y compris SECURITY DEFINER, search_path et les fins de ligne CRLF du corps.
-- create or replace conserve le propriétaire et les droits (grants) existants.
-- Les fonctions guest_add_program_exercise* insèrent depuis leurs paramètres (pas de copie) : non concernées.

CREATE OR REPLACE FUNCTION public.copy_program_to(p_src uuid, p_to uuid, p_by uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v uuid;
begin
  insert into public.programs (name, description, day_groups, is_official, owner_user_id, created_by, source_template)
    select name, description, day_groups, false, p_to, p_by, id from public.programs where id = p_src returning id into v;
  insert into public.program_exercises (program_id, exercise_id, order_index, sets, reps, rest_seconds, notes, day_label, superset_group, variant_exercise_id, custom_name, load_spec, cardio)
    select v, exercise_id, order_index, sets, reps, rest_seconds, notes, day_label, superset_group, variant_exercise_id, custom_name, load_spec, cardio
      from public.program_exercises where program_id = p_src;
  return v;
end $function$;

CREATE OR REPLACE FUNCTION public.transfer_to_client(p_to uuid, p_session_ids uuid[], p_program_ids uuid[] DEFAULT '{}'::uuid[], p_mode text DEFAULT 'move'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  v_sids uuid[]; v_pids uuid[];
  v_to_role text; v_keep_name boolean;
  ns int := 0; np int := 0; nc int := 0;
  pid uuid; newp uuid; remaining int; twin uuid;
  s record; news uuid;
  pmap jsonb := '{}'::jsonb;
begin
  if me is null then raise exception 'non connecte'; end if;
  if p_to is null or p_to = me then raise exception 'destinataire invalide'; end if;
  if p_mode not in ('move', 'copy') then raise exception 'mode invalide'; end if;
  select role into v_to_role from public.profiles where id = p_to;
  if v_to_role is null then raise exception 'compte introuvable'; end if;
  if not (public.can_manage(p_to) or (public.is_admin() and v_to_role in ('coach', 'admin'))) then
    raise exception 'interdit : ce compte n''est pas un de tes clients';
  end if;
  v_keep_name := v_to_role in ('coach', 'admin');

  select coalesce(array_agg(id), '{}') into v_sids from public.sessions
   where id = any(coalesce(p_session_ids, '{}')) and user_id = me and for_name is not null;
  select coalesce(array_agg(id), '{}') into v_pids from public.programs
   where id = any(coalesce(p_program_ids, '{}')) and owner_user_id = me and not is_official;

  perform set_config('request.jwt.claims', '', true);

  if p_mode = 'move' then
    update public.sessions set user_id = p_to, for_name = case when v_keep_name then for_name else null end, badge_eligible = false
     where id = any(v_sids);
    get diagnostics ns = row_count;
    foreach pid in array v_pids loop
      twin := case when v_keep_name then null else public.client_program_named(p_to, (select name from public.programs where id = pid)) end;
      if twin is not null then
        -- il a déjà ce programme : on y range les séances, le tien reste chez toi
        update public.sessions set program_id = twin where program_id = pid and id = any(v_sids);
        continue;
      end if;
      select count(*) into remaining from public.sessions where program_id = pid and not (id = any(v_sids));
      if remaining = 0 then
        update public.programs set owner_user_id = p_to, owner_guest_id = null, created_by = case when v_keep_name then p_to else created_by end,
               archived_for = case when v_keep_name then coalesce((select for_name from public.sessions where program_id = pid and for_name is not null limit 1), 'Archive') else null end
         where id = pid;
        np := np + 1;
      else
        insert into public.programs (name, description, day_groups, is_official, owner_user_id, created_by, archived_for)
          select name, description, day_groups, false, p_to, case when v_keep_name then p_to else me end, case when v_keep_name then coalesce((select for_name from public.sessions where program_id = pid and for_name is not null limit 1), 'Archive') end from public.programs where id = pid returning id into newp;
        insert into public.program_exercises (program_id, exercise_id, order_index, sets, reps, rest_seconds, notes, day_label, superset_group, variant_exercise_id, custom_name, load_spec, cardio)
          select newp, exercise_id, order_index, sets, reps, rest_seconds, notes, day_label, superset_group, variant_exercise_id, custom_name, load_spec, cardio
            from public.program_exercises where program_id = pid;
        update public.sessions set program_id = newp where program_id = pid and id = any(v_sids);
        nc := nc + 1;
      end if;
    end loop;
  else
    foreach pid in array v_pids loop
      twin := case when v_keep_name then null else public.client_program_named(p_to, (select name from public.programs where id = pid)) end;
      if twin is not null then pmap := pmap || jsonb_build_object(pid::text, twin::text); continue; end if;
      insert into public.programs (name, description, day_groups, is_official, owner_user_id, created_by, archived_for)
        select name, description, day_groups, false, p_to, case when v_keep_name then p_to else me end, case when v_keep_name then coalesce((select for_name from public.sessions where program_id = pid and for_name is not null limit 1), 'Archive') end from public.programs where id = pid returning id into newp;
      insert into public.program_exercises (program_id, exercise_id, order_index, sets, reps, rest_seconds, notes, day_label, superset_group, variant_exercise_id, custom_name, load_spec, cardio)
        select newp, exercise_id, order_index, sets, reps, rest_seconds, notes, day_label, superset_group, variant_exercise_id, custom_name, load_spec, cardio
          from public.program_exercises where program_id = pid;
      pmap := pmap || jsonb_build_object(pid::text, newp::text);
      np := np + 1;
    end loop;
    for s in select * from public.sessions where id = any(v_sids) order by started_at loop
      insert into public.sessions (program_id, user_id, started_at, completed_at, day_label, source, declared_seconds, badge_eligible, edit_unlocked, imported, date_unknown, for_name)
        values (coalesce((pmap ->> s.program_id::text)::uuid, s.program_id), p_to, s.started_at, s.completed_at, s.day_label, s.source, s.declared_seconds, false, false, s.imported, s.date_unknown,
                case when v_keep_name then s.for_name else null end)
        returning id into news;
      insert into public.session_logs (session_id, exercise_id, set_number, step, reps, charge, completed_at, duration_seconds, distance_km, hold_seconds, exercise_order)
        select news, exercise_id, set_number, step, reps, charge, completed_at, duration_seconds, distance_km, hold_seconds, exercise_order from public.session_logs where session_id = s.id;
      ns := ns + 1;
    end loop;
  end if;
  return jsonb_build_object('sessions', ns, 'programs', np, 'copied', nc, 'mode', p_mode);
end $function$;

CREATE OR REPLACE FUNCTION public.copy_history_to_me(p_from uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  label text;
  s record; news uuid; newp uuid;
  pmap jsonb := '{}'::jsonb;
  ns int := 0; np int := 0;
begin
  if me is null then raise exception 'non connecte'; end if;
  if p_from is null or p_from = me then raise exception 'compte invalide'; end if;
  if not public.can_manage(p_from) then raise exception 'interdit : ce compte n''est pas un de tes clients'; end if;
  select coalesce(nullif(trim(full_name), ''), split_part(email, '@', 1), 'Ancien client') into label from public.profiles where id = p_from;
  if label is null then raise exception 'compte introuvable'; end if;

  perform set_config('request.jwt.claims', '', true);

  for s in select * from public.sessions x
            where x.user_id = p_from and x.guest_id is null
              and not exists (select 1 from public.sessions c
                               where c.user_id = me and c.for_name = label and c.started_at = x.started_at
                                 and c.day_label is not distinct from x.day_label)
            order by x.started_at loop
    if s.program_id is not null and not (pmap ? s.program_id::text) then
      insert into public.programs (name, description, day_groups, is_official, owner_user_id, created_by, archived_for)
        select name, description, day_groups, false, me, me, label from public.programs where id = s.program_id returning id into newp;
      if newp is not null then
        insert into public.program_exercises (program_id, exercise_id, order_index, sets, reps, rest_seconds, notes, day_label, superset_group, variant_exercise_id, custom_name, cardio)
          select newp, exercise_id, order_index, sets, reps, rest_seconds, notes, day_label, superset_group, variant_exercise_id, custom_name, cardio
            from public.program_exercises where program_id = s.program_id;
        pmap := pmap || jsonb_build_object(s.program_id::text, newp::text);
        np := np + 1;
      end if;
    end if;
    insert into public.sessions (program_id, user_id, started_at, completed_at, day_label, source, declared_seconds, badge_eligible, edit_unlocked, imported, date_unknown, for_name)
      values ((pmap ->> s.program_id::text)::uuid, me, s.started_at, s.completed_at, s.day_label, s.source, s.declared_seconds, false, false, s.imported, s.date_unknown, label)
      returning id into news;
    insert into public.session_logs (session_id, exercise_id, set_number, reps, charge, completed_at, duration_seconds, distance_km)
      select news, exercise_id, set_number, reps, charge, completed_at, duration_seconds, distance_km from public.session_logs where session_id = s.id;
    ns := ns + 1;
  end loop;

  return jsonb_build_object('sessions', ns, 'programs', np, 'name', label);
end $function$;

-- ---------------------------------------------------------------------------------------------
-- Vérification (à lancer APRÈS application, dans l'éditeur SQL en tant que postgres).
-- Le bloc crée un programme jetable avec une ligne cardio, le copie avec copy_program_to,
-- contrôle aussi que les trois définitions live contiennent bien « cardio » dans chaque copie,
-- puis lève TOUJOURS une exception : tout est annulé (rien n'est écrit en base).
-- Résultat attendu : ERROR « OK cardio copié : {...} » ; tout autre message = échec.
--
-- do $verif$
-- declare
--   v_user uuid := (select id from public.profiles order by created_at limit 1);
--   v_ex uuid := (select id from public.exercises limit 1);
--   v_src uuid; v_copy uuid; v_cardio jsonb; v_def text; v_n int;
-- begin
--   insert into public.programs (name, owner_user_id, created_by) values ('zz verif cardio', v_user, v_user) returning id into v_src;
--   insert into public.program_exercises (program_id, exercise_id, order_index, sets, cardio)
--     values (v_src, v_ex, 0, 1, '{"type":"intervals","work_s":20,"rest_s":10,"reps":8}'::jsonb);
--   v_copy := public.copy_program_to(v_src, v_user, v_user);
--   select cardio into v_cardio from public.program_exercises where program_id = v_copy;
--   if v_cardio is null then raise exception 'ÉCHEC : copy_program_to a perdu cardio'; end if;
--   foreach v_def in array array['copy_program_to','transfer_to_client','copy_history_to_me'] loop
--     select count(*) into v_n from regexp_matches(
--       pg_get_functiondef(('public.' || v_def)::regproc),
--       'insert into public\.program_exercises \([^)]*, cardio\)\s+select [^\n]*, cardio\s', 'g');
--     if v_n <> case v_def when 'transfer_to_client' then 2 else 1 end then
--       raise exception 'ÉCHEC : % a % copie(s) avec cardio', v_def, v_n;
--     end if;
--   end loop;
--   raise exception 'OK cardio copié : %', v_cardio;
-- end $verif$;
