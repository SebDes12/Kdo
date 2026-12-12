-- =====================================================================
-- Ordre des idées dans un événement, choisi par la personne qui reçoit.
--
-- Chacun (ou le parent pour son enfant) range ses idées d'un événement
-- dans l'ordre qu'il veut : c'est cet ordre que voient ceux qui offrent
-- (les idées encore libres restent devant les idées déjà choisies).
--
--   * position null : pas encore rangée. Tant que rien n'est rangé,
--     l'ordre reste celui d'avant (priorité ★, puis date d'ajout) ; une
--     idée ajoutée après coup se place après les idées rangées.
--   * seul celui qui gère la liste (la personne ou son parent) change
--     l'ordre : l'auteur d'une suggestion secrète ne peut pas la remonter.
--   * l'ordre appartient à l'événement : une idée reportée ailleurs
--     repart sans position.
-- =====================================================================

alter table public.ideas add column position integer check (position >= 0);

create or replace function public.ideas_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.beneficiary_id <> old.beneficiary_id or new.created_by is distinct from old.created_by then
      raise exception 'Le bénéficiaire et l''auteur d''une idée ne peuvent pas changer';
    end if;
    if new.position is distinct from old.position
       and public.current_member_id() is not null and not public.can_manage_list(new.beneficiary_id) then
      raise exception 'Seule la personne qui reçoit (ou son parent) range ses idées';
    end if;
    new.updated_at := now();
    if new.event_id is not distinct from old.event_id or new.deleted_at is not null then
      return new;
    end if;
    -- Reportée vers un autre événement : elle n'y a pas encore de place.
    new.position := null;
  elsif new.position is not null and public.current_member_id() is not null
        and not public.can_manage_list(new.beneficiary_id) then
    raise exception 'Seule la personne qui reçoit (ou son parent) range ses idées';
  end if;

  if new.event_id is not null then
    if not public.event_accepts_ideas(new.event_id) then
      raise exception 'Cet événement est terminé ou supprimé';
    end if;
    if not public.member_in_event(new.event_id, new.beneficiary_id) then
      raise exception 'Cette personne ne fait partie d''aucun groupe de l''événement';
    end if;
  end if;

  -- Les réservations suivent l'idée, seulement pour ceux qui la verront encore.
  if tg_op = 'UPDATE' and old.event_id is not null and new.event_id is not null
     and public.event_is_active(old.event_id) then
    update public.contributions c set event_id = new.event_id
    where c.idea_id = new.id and c.event_id = old.event_id
      and (public.members_share_event_group(new.event_id, c.member_id, new.beneficiary_id)
           or exists (select 1 from public.parent_links pl
                      where pl.parent_id = c.member_id and pl.child_id = new.beneficiary_id));
  end if;
  return new;
end $$;
