-- =====================================================================
-- Déplacer une idée déjà choisie vers un événement d'un autre groupe.
--
-- Avant : la réservation suivait toujours l'idée. Si la personne qui
-- l'avait choisie ne fait pas partie du nouvel événement, sa réservation
-- partait vers un événement qu'elle ne voit pas : le cadeau disparaissait
-- de « J'offre » sans avertissement, et restait « déjà choisi par
-- quelqu'un » pour les autres.
--
-- Désormais, une réservation ne suit l'idée que si la personne qui l'a
-- faite peut encore la voir dans le nouvel événement (elle partage avec
-- la personne qui reçoit un des groupes de cet événement, ou elle en est
-- le parent). Sinon, elle reste sur l'ancien événement : la personne est
-- prévenue (« X l'a retirée de … ») et garde ou annule son choix ; dans
-- le nouvel événement, l'idée est de nouveau libre.
-- =====================================================================

-- Le membre a partage avec le membre b au moins un des groupes de l'événement e.
create or replace function public.members_share_event_group(e uuid, a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.event_groups eg
    join public.group_members ga on ga.group_id = eg.group_id and ga.member_id = a
    join public.group_members gb on gb.group_id = eg.group_id and gb.member_id = b
    where eg.event_id = e
  )
$$;

create or replace function public.ideas_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.beneficiary_id <> old.beneficiary_id or new.created_by is distinct from old.created_by then
      raise exception 'Le bénéficiaire et l''auteur d''une idée ne peuvent pas changer';
    end if;
    new.updated_at := now();
    if new.event_id is not distinct from old.event_id or new.deleted_at is not null then
      return new;
    end if;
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

-- Interne au déclencheur : ne doit pas servir à sonder les groupes des autres.
revoke all on function public.members_share_event_group(uuid, uuid, uuid) from public, kdo_user;
