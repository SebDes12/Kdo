import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { deleteEvent, updateEvent } from "@/app/actions/events";
import { ConfirmButton } from "@/components/client";
import { PageHeader } from "@/components/ui";
import { getSession } from "@/lib/session";
import { EVENTS_SQL } from "@/lib/ideas";
import type { EventRow } from "@/lib/types";
import { isUuid } from "@/lib/format";
import { EventForm } from "../../event-form";
import { myGroups, surpriseCandidates } from "../../load";

export const metadata: Metadata = { title: "Modifier l'événement" };

export default async function EditEventPage({ params }: PageProps<"/evenements/[id]/modifier">) {
  const { id } = await params;
  const session = await getSession();
  const { q } = session;
  const [ev] = isUuid(id)
    ? await q<EventRow & { manage: boolean }>(`select x.*, can_manage_event(x.id) as manage from (${EVENTS_SQL} where e.id = $1) x`, [id])
    : [];
  if (!ev || !ev.manage || ev.deleted_at) notFound();
  const [groups, people] = await Promise.all([myGroups(session), surpriseCandidates(session)]);
  // La personne fêtée reste proposée même si elle n'est pas dans mes groupes (choisie par un autre organisateur).
  const fete = session.member(ev.surprise_for);
  const keepSurprise = fete && !people.some((p) => p.id === fete.id) ? fete.id : null;
  if (fete && keepSurprise) people.push({ id: fete.id, display_name: fete.display_name, group_ids: [] });

  return (
    <>
      <PageHeader back={{ href: `/evenements/${id}`, label: ev.name }} title="Modifier l'événement" />
      <EventForm
        action={updateEvent.bind(null, id)}
        groups={groups}
        people={people}
        keepSurprise={keepSurprise}
        initial={{
          name: ev.name,
          date: ev.event_date,
          end: ev.end_date,
          groups: (ev.event_groups ?? []).map((g) => g.group_id),
          surprise: ev.surprise_for ?? null,
        }}
        submitLabel="Enregistrer"
      />
      <form action={deleteEvent.bind(null, id)} className="mt-8 border-t border-line pt-6">
        <ConfirmButton
          title="Supprimer cet événement ?"
          message="Les idées sont conservées (en réserve) mais les choix déjà faits sont perdus."
          confirmLabel="Supprimer"
        >
          Supprimer l&apos;événement
        </ConfirmButton>
      </form>
    </>
  );
}
