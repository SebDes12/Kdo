import "server-only";
import type { Session } from "@/lib/session";
import type { Group } from "@/lib/types";

/** Groupes dont je suis membre, avec leur nombre de membres. */
export async function myGroups(session: Session) {
  return session.q<Group & { count: number; can_create: boolean }>(
    `select g.id, g.name, g.created_by,
            (select count(*)::int from group_members x where x.group_id = g.id) as count,
            (g.event_creation = 'members' or is_group_admin(g.id)) as can_create
     from groups g
     where exists (select 1 from group_members gm where gm.group_id = g.id and gm.member_id = $1)
     order by g.name`,
    [session.me.id],
  );
}

export type SurpriseCandidate = { id: string; display_name: string; group_ids: string[] };

/**
 * Personnes que l'on peut fêter par surprise : les membres des groupes dont
 * je fais moi-même partie (pas ceux des groupes de mes enfants), sauf moi,
 * avec ceux de ces groupes auxquels elles appartiennent.
 */
export async function surpriseCandidates(session: Session) {
  return session.q<SurpriseCandidate>(
    `select m.id, m.display_name, array_agg(gm.group_id order by gm.group_id) as group_ids
     from group_members gm join members m on m.id = gm.member_id
     where gm.group_id in (select group_id from group_members where member_id = $1) and m.id <> $1
     group by m.id, m.display_name
     order by m.display_name`,
    [session.me.id],
  );
}
