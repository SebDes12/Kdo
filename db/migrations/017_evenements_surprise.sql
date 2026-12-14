-- =====================================================================
-- Événements surprise.
--
-- Un événement peut être une surprise pour une personne (surprise_for) :
-- un anniversaire organisé avec les enfants, par exemple. Cette personne
-- reste dans ses groupes (il le faut pour lui offrir quelque chose),
-- mais :
--   * elle ne voit pas l'événement, même si elle est membre d'un de ses
--     groupes, parent d'un enfant membre ou administratrice du groupe ;
--   * elle ne voit pas ses groupes rattachés, ni les idées qui y sont ;
--   * elle ne peut ni le modifier, ni le supprimer, ni le restaurer ;
--   * on ne peut pas organiser sa propre surprise.
-- Dans un événement surprise, on ne met que des suggestions secrètes pour
-- la personne fêtée : aucune autre liste, rien qu'elle puisse voir.
-- =====================================================================

alter table public.events
  add column surprise_for uuid references public.members (id) on delete set null;

grant update (surprise_for) on public.events to kdo_user;

-- ---------------------------------------------------------------------
-- Fonctions d'aide
-- ---------------------------------------------------------------------

-- L'événement e est une surprise pour moi.
create or replace function public.is_surprise_for_me(e uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.events
                 where id = e and surprise_for = public.current_member_id())
$$;

create or replace function public.is_event_member(e uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not public.is_surprise_for_me(e) and public.member_in_event(e, public.current_member_id())
$$;

create or replace function public.can_view_event(e uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not public.is_surprise_for_me(e)
     and (exists (select 1 from public.events ev where ev.id = e and ev.created_by = public.current_member_id())
          or public.is_event_member(e)
          or exists (select 1 from public.parent_links pl
                     where pl.parent_id = public.current_member_id() and public.member_in_event(e, pl.child_id)))
$$;

create or replace function public.can_manage_event(e uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not public.is_surprise_for_me(e)
     and (exists (select 1 from public.events where id = e and created_by = public.current_member_id())
          or exists (select 1 from public.event_groups eg where eg.event_id = e and public.is_group_admin(eg.group_id)))
$$;

create or replace function public.shares_event_group(e uuid, m uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not public.is_surprise_for_me(e) and exists (
    select 1 from public.event_groups eg
    join public.group_members a on a.group_id = eg.group_id and a.member_id = public.current_member_id()
    join public.group_members b on b.group_id = eg.group_id and b.member_id = m
    where eg.event_id = e
  )
$$;

-- Une réservation ne suit jamais une idée vers la surprise de celui qui l'a faite.
create or replace function public.members_share_event_group(e uuid, a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.events where id = e and surprise_for = a)
     and exists (
       select 1 from public.event_groups eg
       join public.group_members ga on ga.group_id = eg.group_id and ga.member_id = a
       join public.group_members gb on gb.group_id = eg.group_id and gb.member_id = b
       where eg.event_id = e
     )
$$;
revoke all on function public.members_share_event_group(uuid, uuid, uuid) from public, kdo_user;

-- ---------------------------------------------------------------------
-- Événements : la personne fêtée ne les voit pas, même dans la corbeille
-- ---------------------------------------------------------------------

drop policy events_select on public.events;
create policy events_select on public.events for select to kdo_user
  using (
    surprise_for is distinct from public.current_member_id()
    and case when deleted_at is null
      then created_by = public.current_member_id() or public.can_view_event(id)
      -- Dans la corbeille : visible de ceux qui peuvent le restaurer, et de ceux qui y avaient choisi un cadeau
      else public.can_manage_event(id) or public.has_contribution_in_event(id)
    end
  );

create or replace function public.events_surprise_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.surprise_for is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.surprise_for is not distinct from old.surprise_for then
    return new;
  end if;
  if public.current_member_id() is not null then
    if new.surprise_for = public.current_member_id() then
      raise exception 'Tu ne peux pas organiser ta propre surprise';
    end if;
    if not public.can_see_member(new.surprise_for) then
      raise exception 'Personne inconnue';
    end if;
  end if;
  if tg_op = 'UPDATE' and exists (
    select 1 from public.ideas
    where event_id = new.id and deleted_at is null
      and (beneficiary_id <> new.surprise_for or not is_secret)
  ) then
    raise exception 'Cet événement contient déjà des idées que la personne fêtée pourrait voir : retire-les avant d''en faire une surprise';
  end if;
  return new;
end $$;
create trigger events_surprise_guard before insert or update on public.events
for each row execute function public.events_surprise_guard();

-- ---------------------------------------------------------------------
-- Idées : dans une surprise, seulement des suggestions secrètes pour la
-- personne fêtée.
-- ---------------------------------------------------------------------

create or replace function public.ideas_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  fete uuid;
begin
  if tg_op = 'UPDATE' then
    if new.beneficiary_id <> old.beneficiary_id or new.created_by is distinct from old.created_by then
      raise exception 'Le bénéficiaire et l''auteur d''une idée ne peuvent pas changer';
    end if;
    if new.position is distinct from old.position
       and public.current_member_id() is not null and not public.can_manage_list(new.beneficiary_id) then
      raise exception 'Seule la personne qui reçoit (ou son parent) range ses idées';
    end if;
  elsif new.position is not null and public.current_member_id() is not null
        and not public.can_manage_list(new.beneficiary_id) then
    raise exception 'Seule la personne qui reçoit (ou son parent) range ses idées';
  end if;

  -- Vérifié même sans changement d'événement : on ne rend pas visible une idée d'une surprise.
  if new.event_id is not null and new.deleted_at is null then
    select surprise_for into fete from public.events where id = new.event_id;
    if fete is not null and (new.beneficiary_id <> fete or not new.is_secret) then
      raise exception 'Événement surprise : on n''y met que des idées secrètes pour la personne fêtée';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    new.updated_at := now();
    if new.event_id is not distinct from old.event_id or new.deleted_at is not null then
      return new;
    end if;
    -- Reportée vers un autre événement : elle n'y a pas encore de place.
    new.position := null;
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

revoke all on function public.is_surprise_for_me(uuid) from public;
grant execute on function public.is_surprise_for_me(uuid) to kdo_user;
revoke all on function public.events_surprise_guard() from public, kdo_user;
