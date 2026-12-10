-- Dossier relié à un client : un programme rangé (ou modifié) dans ce dossier est donné au client,
-- et sa copie chez le client est remise à jour à chaque enregistrement.
-- Avant : le programme n'arrivait chez le client qu'à la première séance faite (session_send_to_client)
-- ou par « Donner », et les modifications suivantes du coach ne suivaient pas.
-- Copie ciblée : celle du client créée depuis ce programme (source_template), sinon un programme du même nom
-- que le coach lui a donné. Un programme que le client a créé lui-même n'est jamais écrasé.

CREATE OR REPLACE FUNCTION public.folder_program_sync(p_program uuid, p_client uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); p public.programs; t public.programs;
begin
  if me is null then raise exception 'non connecte'; end if;
  select * into p from public.programs where id = p_program and owner_user_id = me and not is_official;
  if p.id is null then return jsonb_build_object('status', 'skipped'); end if;
  if p_client is null or p_client = me or not public.can_manage(p_client) then return jsonb_build_object('status', 'skipped'); end if;

  select * into t from public.programs where owner_user_id = p_client and source_template = p.id and not is_official order by created_at limit 1;
  if t.id is null then
    select * into t from public.programs where id = public.client_program_named(p_client, p.name);
  end if;

  if t.id is null then
    perform public.copy_program_to(p.id, p_client, me);
    return jsonb_build_object('status', 'given', 'client', public.person_name(p_client));
  end if;
  if t.created_by is distinct from me then
    return jsonb_build_object('status', 'skipped', 'client', public.person_name(p_client));
  end if;

  update public.programs set name = p.name, description = p.description, day_groups = p.day_groups,
         source_template = p.id, updated_at = now()
   where id = t.id;
  delete from public.program_exercises where program_id = t.id;
  insert into public.program_exercises (program_id, exercise_id, order_index, sets, reps, rest_seconds, notes, day_label, superset_group, variant_exercise_id, custom_name, load_spec, cardio)
    select t.id, exercise_id, order_index, sets, reps, rest_seconds, notes, day_label, superset_group, variant_exercise_id, custom_name, load_spec, cardio
      from public.program_exercises where program_id = p.id;
  return jsonb_build_object('status', 'updated', 'client', public.person_name(p_client));
end $function$;

revoke all on function public.folder_program_sync(uuid, uuid) from public, anon;
grant execute on function public.folder_program_sync(uuid, uuid) to authenticated;
