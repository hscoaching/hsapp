-- Blocs cardio pour les personnes sans compte : variantes _cardio des RPC invité _ext.
-- Mêmes contrôles de propriété que les _ext, plus la colonne program_exercises.cardio.

create or replace function public.guest_add_program_exercise_cardio(
  p_token uuid, p_program_id uuid, p_exercise_id uuid, p_order_index integer, p_sets integer,
  p_reps text, p_rest_seconds integer, p_notes text, p_day_label text, p_superset_group integer,
  p_variant_id uuid, p_cardio jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_guest uuid; v_owns boolean; v_id uuid;
begin
  select id into v_guest from public.guest_profiles where device_token = p_token;
  select exists(select 1 from public.programs where id = p_program_id and owner_guest_id = v_guest) into v_owns;
  if not v_owns then raise exception 'not authorized'; end if;
  insert into public.program_exercises (program_id, exercise_id, order_index, sets, reps, rest_seconds, notes, day_label, superset_group, variant_exercise_id, cardio)
  values (p_program_id, p_exercise_id, p_order_index, p_sets, p_reps, p_rest_seconds, p_notes, p_day_label, p_superset_group, p_variant_id, p_cardio)
  returning id into v_id;
  return v_id;
end;
$function$;

create or replace function public.guest_update_program_exercise_cardio(
  p_token uuid, p_id uuid, p_exercise_id uuid, p_order_index integer, p_sets integer,
  p_reps text, p_rest_seconds integer, p_day_label text, p_superset_group integer,
  p_variant_id uuid, p_cardio jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_guest uuid; v_owns boolean;
begin
  select id into v_guest from public.guest_profiles where device_token = p_token;
  select exists(
    select 1 from public.program_exercises pe
    join public.programs p on p.id = pe.program_id
    where pe.id = p_id and p.owner_guest_id = v_guest
  ) into v_owns;
  if not v_owns then raise exception 'not authorized'; end if;
  update public.program_exercises
  set exercise_id = p_exercise_id, order_index = p_order_index, sets = p_sets, reps = p_reps, rest_seconds = p_rest_seconds,
      day_label = p_day_label, superset_group = p_superset_group, variant_exercise_id = p_variant_id, cardio = p_cardio
  where id = p_id;
end;
$function$;

-- Mêmes droits que les _ext (PUBLIC, anon, authenticated, service_role : EXECUTE, par défaut à la création).
grant execute on function public.guest_add_program_exercise_cardio(uuid,uuid,uuid,integer,integer,text,integer,text,text,integer,uuid,jsonb) to anon, authenticated;
grant execute on function public.guest_update_program_exercise_cardio(uuid,uuid,uuid,integer,integer,text,integer,text,integer,uuid,jsonb) to anon, authenticated;
