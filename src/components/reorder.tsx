"use client";

import { useState } from "react";
import { reorderIdeas } from "@/app/actions/ideas";
import { SubmitButton } from "@/components/client";

export type ReorderItem = { id: string; title: string; priority: number; thumb: string | null };

/**
 * Liste d'idées d'un événement avec un bouton « Changer l'ordre » :
 * flèches ↑ ↓ (téléphone, clavier) ou glisser-déposer, puis « Enregistrer ».
 * Hors réorganisation, affiche simplement la liste (children).
 */
export function ReorderIdeas({
  items,
  event,
  owner,
  back,
  intro,
  children,
}: {
  items: ReorderItem[];
  event: string;
  owner: string;
  back: string;
  /** Explication affichée en tête (qui verra cet ordre). */
  intro: string;
  children: React.ReactNode;
}) {
  // Liée à l'ordre affiché : une fois l'ordre enregistré, la liste revient d'elle-même.
  const signature = items.map((it) => it.id).join();
  const [editingFor, setEditingFor] = useState<string | null>(null);
  const editing = editingFor === signature;
  const [order, setOrder] = useState(items);
  const [dragged, setDragged] = useState<number | null>(null);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    setOrder(next);
  };

  if (!editing) {
    return (
      <>
        {items.length > 1 && (
          <div className="-mt-1 mb-3 flex justify-end">
            <button
              type="button"
              className="btn-ghost px-2 py-1 text-xs"
              onClick={() => {
                setOrder(items);
                setEditingFor(signature);
              }}
            >
              ↕️ Changer l&apos;ordre
            </button>
          </div>
        )}
        {children}
      </>
    );
  }

  const changed = order.some((it, i) => it.id !== items[i]?.id);

  return (
    <form action={reorderIdeas} className="card overflow-hidden">
      <input type="hidden" name="event" value={event} />
      <input type="hidden" name="owner" value={owner} />
      <input type="hidden" name="back" value={back} />
      {order.map((it) => (
        <input key={it.id} type="hidden" name="ids" value={it.id} />
      ))}

      <p className="border-b border-line bg-stone-50/60 px-4 py-2.5 text-sm text-muted">
        {intro}
      </p>

      <ol className="divide-y divide-line">
        {order.map((it, i) => (
          <li
            key={it.id}
            draggable
            onDragStart={(e) => {
              setDragged(i);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (dragged === null) return;
              e.preventDefault();
              if (dragged !== i) {
                move(dragged, i);
                setDragged(i);
              }
            }}
            onDragEnd={() => setDragged(null)}
            className={`flex items-center gap-3 px-3 py-2 ${dragged === i ? "bg-brand-50" : "bg-white"}`}
          >
            <span className="cursor-grab select-none text-muted" aria-hidden title="Glisser pour déplacer">⠿</span>
            <span className="w-5 shrink-0 text-right text-sm font-extrabold text-muted">{i + 1}</span>
            {it.thumb && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={it.thumb} alt="" className="size-9 shrink-0 rounded-lg border border-line object-cover" loading="lazy" />
            )}
            <span className="min-w-0 flex-1 truncate font-bold">
              {it.title}
              {it.priority > 0 && <span className="ml-1.5 text-xs text-amber-500">{"★".repeat(it.priority)}</span>}
            </span>
            <span className="flex shrink-0 gap-1">
              <button
                type="button"
                className="btn-ghost px-2 py-1 disabled:opacity-30"
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
                aria-label={`Monter « ${it.title} »`}
              >
                ↑
              </button>
              <button
                type="button"
                className="btn-ghost px-2 py-1 disabled:opacity-30"
                disabled={i === order.length - 1}
                onClick={() => move(i, i + 1)}
                aria-label={`Descendre « ${it.title} »`}
              >
                ↓
              </button>
            </span>
          </li>
        ))}
      </ol>

      <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-2.5">
        <button type="button" className="btn-ghost py-2 text-xs" onClick={() => setEditingFor(null)}>
          Annuler
        </button>
        {changed ? (
          <SubmitButton className="btn-primary py-2 text-xs" pendingText="Enregistrement…">
            Enregistrer l&apos;ordre
          </SubmitButton>
        ) : (
          <button type="button" className="btn-primary py-2 text-xs opacity-50" disabled>
            Enregistrer l&apos;ordre
          </button>
        )}
      </div>
    </form>
  );
}
