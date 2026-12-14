import Link from "next/link";
import { SubmitButton } from "@/components/client";
import type { Group } from "@/lib/types";
import { SurpriseSelect } from "./surprise-select";

export function EventForm({
  action,
  groups,
  people,
  keepSurprise,
  initial,
  submitLabel,
}: {
  action: (fd: FormData) => Promise<void>;
  /** Groupes dont je suis membre. */
  groups: (Group & { count: number; can_create: boolean })[];
  /** Personnes que l'on peut fêter par surprise, avec leurs groupes (parmi les miens). */
  people: { id: string; display_name: string; group_ids: string[] }[];
  /** Personne fêtée choisie par un autre organisateur, hors de mes groupes. */
  keepSurprise?: string | null;
  initial?: { name: string; date: string; end: string; groups: string[]; surprise: string | null };
  submitLabel: string;
}) {
  // Un seul groupe où je peux créer : il est coché d'office.
  const creatable = groups.filter((g) => g.can_create);
  const checked = (g: Group & { can_create: boolean }) =>
    initial ? initial.groups.includes(g.id) : creatable.length === 1 && g.can_create;

  return (
    <form action={action} className="card space-y-5 p-5">
      <div>
        <label className="label" htmlFor="name">Nom</label>
        <input id="name" name="name" className="field" placeholder="Noël 2026, Anniversaire de Léo…" defaultValue={initial?.name} required maxLength={80} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="date">Date (début)</label>
          <input id="date" name="date" type="date" className="field" defaultValue={initial?.date} required />
        </div>
        <div>
          <label className="label" htmlFor="end">Jusqu&apos;au (facultatif)</label>
          <input
            id="end"
            name="end"
            type="date"
            className="field"
            defaultValue={initial && initial.end !== initial.date ? initial.end : ""}
          />
          <p className="hint">Si on fête en plusieurs fois. On peut choisir des cadeaux jusqu&apos;à cette date.</p>
        </div>
      </div>
      <fieldset>
        <legend className="label">Pour quel(s) groupe(s) ?</legend>
        {groups.length === 0 ? (
          <p className="text-sm text-muted">
            Tu ne fais partie d&apos;aucun groupe.{" "}
            <Link href="/famille#groupes" className="font-bold text-brand-600">Crée d&apos;abord un groupe</Link>.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {groups.map((g) => (
              <label
                key={g.id}
                title={g.can_create ? undefined : "Seuls les administrateurs de ce groupe peuvent y créer des événements"}
                className={`flex items-center gap-2 rounded-full border-2 border-line bg-white px-3 py-1.5 text-sm font-bold has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50 has-[:checked]:text-brand-700 ${
                  g.can_create ? "cursor-pointer" : "cursor-not-allowed opacity-50"
                }`}
              >
                <input
                  type="checkbox"
                  name="groups"
                  value={g.id}
                  disabled={!g.can_create && !initial?.groups.includes(g.id)}
                  defaultChecked={checked(g)}
                  className="size-4 accent-brand-600"
                />
                👥 {g.name} <span className="font-semibold text-muted">· {g.count}</span>
                {!g.can_create && <span className="text-xs font-semibold text-muted">(admins)</span>}
              </label>
            ))}
          </div>
        )}
        <p className="hint">
          Tous les membres de ces groupes voient l&apos;événement. Chacun peut y ajouter sa liste d&apos;idées (pour un
          anniversaire, seule la personne fêtée le fera).
        </p>
      </fieldset>
      <SurpriseSelect
        people={people}
        initialGroups={groups.filter(checked).map((g) => g.id)}
        initial={initial?.surprise ?? null}
        keep={keepSurprise}
      />
      <SubmitButton className="btn-primary w-full sm:w-auto">{submitLabel}</SubmitButton>
    </form>
  );
}
