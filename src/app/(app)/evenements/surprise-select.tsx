"use client";

import { useEffect, useRef, useState } from "react";

type Person = { id: string; display_name: string; group_ids: string[] };

/**
 * Choix de la personne fêtée par surprise : seulement parmi les membres des
 * groupes cochés dans le formulaire, mis à jour à chaque case cochée.
 */
export function SurpriseSelect({
  people,
  initialGroups,
  initial,
  keep,
}: {
  people: Person[];
  /** Groupes cochés au chargement du formulaire. */
  initialGroups: string[];
  initial: string | null;
  /** Personne fêtée choisie par un autre organisateur, dont je ne vois pas les groupes : toujours proposée. */
  keep?: string | null;
}) {
  const ref = useRef<HTMLSelectElement>(null);
  const [groups, setGroups] = useState(initialGroups);
  const [value, setValue] = useState(initial ?? "");

  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const sync = () =>
      setGroups(
        [...form.querySelectorAll<HTMLInputElement>('input[name="groups"]:checked')].map((i) => i.value),
      );
    sync();
    form.addEventListener("change", sync);
    return () => form.removeEventListener("change", sync);
  }, []);

  const shown = people.filter((p) => p.id === keep || p.group_ids.some((g) => groups.includes(g)));
  const current = shown.some((p) => p.id === value) ? value : "";
  const dropped = value && !current ? people.find((p) => p.id === value) : undefined;

  return (
    <div>
      <label className="label" htmlFor="surprise">🤫 Événement surprise ?</label>
      <select
        ref={ref}
        id="surprise"
        name="surprise"
        className="field"
        value={current}
        onChange={(e) => setValue(e.target.value)}
      >
        <option value="">Non, tout le monde le voit</option>
        {shown.map((p) => (
          <option key={p.id} value={p.id}>Oui, surprise pour {p.display_name}</option>
        ))}
      </select>
      {dropped && (
        <p className="hint font-semibold text-amber-700">
          {dropped.display_name} ne fait partie d&apos;aucun groupe coché : l&apos;événement n&apos;est plus une surprise.
        </p>
      )}
      <p className="hint">
        {groups.length === 0
          ? "Coche d'abord un groupe pour choisir la personne fêtée."
          : "La personne fêtée ne verra pas l'événement, même si elle fait partie du groupe ou si son enfant y est. Les autres n'y mettent que des idées secrètes pour elle."}
      </p>
    </div>
  );
}
