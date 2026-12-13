import "server-only";
import type { Session } from "@/lib/session";
import { EVENTS_SQL, memberInEvent } from "@/lib/ideas";
import type { EventRow } from "@/lib/types";

/**
 * Événements à venir des groupes dont `memberId` fait partie, sauf les
 * surprises pour quelqu'un d'autre (on n'y met que des idées pour la personne fêtée).
 */
export async function upcomingEventsFor(session: Session, memberId: string): Promise<EventRow[]> {
  return session.q<EventRow>(
    `${EVENTS_SQL}
     where e.end_date >= current_date and e.deleted_at is null and ${memberInEvent("$1")}
       and (e.surprise_for is null or e.surprise_for = $1)
     order by e.event_date`,
    [memberId],
  );
}
