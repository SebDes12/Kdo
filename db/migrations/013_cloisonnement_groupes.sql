-- =====================================================================
-- Cloisonnement des groupes.
--
-- Avant : tout membre connecté voyait l'annuaire complet (membres, liens
-- parent-enfant, tous les groupes et leurs membres), et dans un
-- événement rattaché à plusieurs groupes, les listes de tous leurs
-- membres.
--
-- Désormais :
-- * on ne voit que ses groupes (et ceux de ses enfants) ;
-- * on ne voit que les personnes de ces groupes, plus sa famille
--   proche (ses parents, ses enfants et leurs autres parents) ;
-- * dans un événement, on ne voit la liste d'une personne que si l'on
--   partage avec elle au moins un des groupes de l'événement.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Fonctions d'aide
-- ---------------------------------------------------------------------

-- Groupes que je vois : ceux dont je fais partie et ceux de mes enfants.
create or replace function public.my_group_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select gm.group_id from public.group_members gm
  where gm.member_id = public.current_member_id()
     or gm.member_id in (select pl.child_id from public.parent_links pl
                         where pl.parent_id = public.current_member_id())
$$;

-- Personnes que je vois : moi, les membres de mes groupes, ma famille proche.
create or replace function public.visible_member_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select public.current_member_id() where public.current_member_id() is not null
  union
  select gm.member_id from public.group_members gm where gm.group_id in (select public.my_group_ids())
  union
  select pl.parent_id from public.parent_links pl where pl.child_id = public.current_member_id()
  union
  select pl.child_id from public.parent_links pl where pl.parent_id = public.current_member_id()
  union
  select other.parent_id from public.parent_links mine
  join public.parent_links other on other.child_id = mine.child_id
  where mine.parent_id = public.current_member_id()
$$;

create or replace function public.can_see_member(m uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select m in (select public.visible_member_ids())
$$;

create or replace function public.is_group_member(g uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members
                 where group_id = g and member_id = public.current_member_id())
$$;

-- Je partage avec m au moins un des groupes de l'événement e.
create or replace function public.shares_event_group(e uuid, m uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.event_groups eg
    join public.group_members a on a.group_id = eg.group_id and a.member_id = public.current_member_id()
    join public.group_members b on b.group_id = eg.group_id and b.member_id = m
    where eg.event_id = e
  )
$$;

-- ---------------------------------------------------------------------
-- Annuaire : membres, liens parent-enfant, groupes
-- ---------------------------------------------------------------------

drop policy members_select on public.members;
create policy members_select on public.members for select to kdo_user
  using (id in (select public.visible_member_ids()));

drop policy parent_links_select on public.parent_links;
create policy parent_links_select on public.parent_links for select to kdo_user
  using (parent_id in (select public.visible_member_ids())
         and child_id in (select public.visible_member_ids()));

drop policy groups_select on public.groups;
create policy groups_select on public.groups for select to kdo_user
  using (id in (select public.my_group_ids()));

drop policy group_members_select on public.group_members;
create policy group_members_select on public.group_members for select to kdo_user
  using (group_id in (select public.my_group_ids()));

-- On n'ajoute à un groupe que quelqu'un que l'on connaît déjà.
drop policy group_members_insert on public.group_members;
create policy group_members_insert on public.group_members for insert to kdo_user
  with check (
    public.current_is_adult()
    and public.can_see_member(member_id)
    and public.is_group_member(group_id)
    and (not is_admin or public.is_group_admin(group_id))
  );

-- Groupes d'un événement : seulement ceux que je vois.
drop policy event_groups_select on public.event_groups;
create policy event_groups_select on public.event_groups for select to kdo_user
  using (public.can_view_event(event_id) and group_id in (select public.my_group_ids()));

-- ---------------------------------------------------------------------
-- Idées : visibles dans un événement seulement si l'on partage un de
-- ses groupes avec la personne qui reçoit.
-- ---------------------------------------------------------------------

create or replace function public.can_view_idea_as_giver(i uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.ideas d
    where d.id = i
      and d.beneficiary_id <> public.current_member_id()
      and (
        public.has_my_contribution(d.id)
        or (d.deleted_at is null and (
              public.is_parent_of(d.beneficiary_id)
              or (d.event_id is not null and public.shares_event_group(d.event_id, d.beneficiary_id))
              or (d.is_secret and d.created_by = public.current_member_id())
            ))
      )
  )
$$;

drop policy ideas_select on public.ideas;
create policy ideas_select on public.ideas for select to kdo_user
  using (
    case when beneficiary_id = public.current_member_id()
      then not is_secret and deleted_at is null   -- ses idées, jamais les secrètes ni les supprimées
      else public.has_my_contribution(id)
        or (deleted_at is null and (
              public.is_parent_of(beneficiary_id)
              or (event_id is not null and public.shares_event_group(event_id, beneficiary_id))
              or (is_secret and created_by = public.current_member_id())
            ))
    end
  );

drop policy ideas_insert on public.ideas;
create policy ideas_insert on public.ideas for insert to kdo_user
  with check (
    created_by = public.current_member_id()
    and case
      when beneficiary_id = public.current_member_id() then not is_secret
      when public.is_parent_of(beneficiary_id) then true
      -- suggestion secrète pour quelqu'un avec qui je partage un groupe de l'événement
      else is_secret and event_id is not null and public.shares_event_group(event_id, beneficiary_id)
    end
  );

-- ---------------------------------------------------------------------
-- Fonctions métier : jamais sur quelqu'un que l'on ne voit pas
-- ---------------------------------------------------------------------

create or replace function public.add_coparent(child uuid, parent uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_parent_of(child) then raise exception 'Vous n''êtes pas parent de cet enfant'; end if;
  if not public.can_see_member(parent) or not exists (select 1 from public.members where id = parent and not is_child) then
    raise exception 'Un parent doit être un adulte';
  end if;
  insert into public.parent_links (parent_id, child_id) values (parent, child) on conflict do nothing;
end $$;

create or replace function public.create_password_reset(target uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  raw text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.current_is_adult() then raise exception 'Réservé aux adultes'; end if;
  if target = public.current_member_id() then
    raise exception 'Change ton propre mot de passe depuis « Mon compte »';
  end if;
  if not public.can_see_member(target)
     or not exists (select 1 from public.members m join public.accounts a on a.member_id = m.id
                    where m.id = target and not m.is_child) then
    raise exception 'Cette personne n''a pas de compte adulte';
  end if;
  insert into public.password_resets (token_hash, member_id, created_by)
    values (encode(sha256(convert_to(raw, 'UTF8')), 'hex'), target, public.current_member_id());
  return raw;
end $$;

revoke all on all functions in schema public from public;
grant execute on all functions in schema public to kdo_user;
