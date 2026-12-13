"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isUuid } from "@/lib/format";
import { attempt, redirectError, redirectOk } from "@/lib/redirect";
import { getSession } from "@/lib/session";
import type { Sql } from "@/lib/db";

function readEvent(fd: FormData, back: string) {
  const name = String(fd.get("name") ?? "").trim();
  const date = String(fd.get("date") ?? "");
  const end = String(fd.get("end") ?? "") || date;
  const groups = [...new Set(fd.getAll("groups").map(String))];
  if (!name) redirectError(back, "Donne un nom à l'événement");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) redirectError(back, "Choisis une date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end) || end < date) redirectError(back, "La date de fin doit être après le début");
  if (!groups.length) redirectError(back, "Choisis au moins un groupe");
  const surprise = String(fd.get("surprise") ?? "") || null;
  if (surprise && !isUuid(surprise)) redirectError(back, "Personne inconnue");
  return { name, date, end, groups, surprise };
}

/** La personne fêtée doit faire partie d'un des groupes : sinon, on ne pourrait rien lui offrir. */
async function checkSurprise(q: Sql, eventId: string, surprise: string | null) {
  if (!surprise) return;
  const [{ ok }] = await q<{ ok: boolean }>("select member_in_event($1, $2) as ok", [eventId, surprise]);
  if (!ok) {
    throw Object.assign(new Error("La personne fêtée doit faire partie d'un des groupes choisis"), { code: "P0001" });
  }
}

export async function createEvent(fd: FormData) {
  const { tx, me } = await getSession();
  const back = "/evenements/nouveau";
  const ev = readEvent(fd, back);
  const id = await attempt(back, () =>
    tx(async (q) => {
      const [row] = await q<{ id: string }>(
        "insert into events (name, event_date, end_date, created_by, surprise_for) values ($1, $2, $3, $4, $5) returning id",
        [ev.name, ev.date, ev.end, me.id, ev.surprise],
      );
      await q("insert into event_groups (event_id, group_id) select $1, unnest($2::uuid[])", [row.id, ev.groups]);
      await checkSurprise(q, row.id, ev.surprise);
      return row.id;
    }),
  );
  revalidatePath("/", "layout");
  redirect(`/evenements/${id}`);
}

export async function updateEvent(eventId: string, fd: FormData) {
  const { tx } = await getSession();
  const back = `/evenements/${eventId}/modifier`;
  const ev = readEvent(fd, back);
  const updated = await attempt(back, () =>
    tx(async (q) => {
      const rows = await q(
        "update events set name = $2, event_date = $3, end_date = $4, surprise_for = $5 where id = $1 returning id",
        [eventId, ev.name, ev.date, ev.end, ev.surprise],
      );
      if (!rows.length) return false;
      await q("delete from event_groups where event_id = $1 and not (group_id = any($2::uuid[]))", [eventId, ev.groups]);
      await q(
        "insert into event_groups (event_id, group_id) select $1, unnest($2::uuid[]) on conflict do nothing",
        [eventId, ev.groups],
      );
      await checkSurprise(q, eventId, ev.surprise);
      return true;
    }),
  );
  if (!updated) redirectError(back, "Seuls le créateur et les administrateurs du groupe peuvent modifier");
  revalidatePath("/", "layout");
  redirectOk(`/evenements/${eventId}`, "Événement modifié");
}

export async function deleteEvent(eventId: string) {
  const { q } = await getSession();
  await attempt(`/evenements/${eventId}/modifier`, () => q("select delete_event($1)", [eventId]));
  revalidatePath("/", "layout");
  redirectOk("/", "Événement mis à la corbeille (restaurable pendant 30 jours)");
}

export async function restoreEvent(eventId: string) {
  const { q } = await getSession();
  await attempt(`/evenements/${eventId}`, () => q("select restore_event($1)", [eventId]));
  revalidatePath("/", "layout");
  redirectOk(`/evenements/${eventId}`, "Événement restauré");
}
