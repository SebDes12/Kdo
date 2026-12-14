import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { createEvent } from "@/app/actions/events";
import { PageHeader } from "@/components/ui";
import { getSession } from "@/lib/session";
import { EventForm } from "../event-form";
import { myGroups, surpriseCandidates } from "../load";

export const metadata: Metadata = { title: "Nouvel événement" };

export default async function NewEventPage() {
  const session = await getSession();
  if (session.me.is_child) redirect("/");
  const [groups, people] = await Promise.all([myGroups(session), surpriseCandidates(session)]);
  return (
    <>
      <PageHeader back={{ href: "/", label: "Accueil" }} title="Nouvel événement" />
      <EventForm action={createEvent} groups={groups} people={people} submitLabel="Créer l'événement" />
    </>
  );
}
