import "server-only";
import { redirect } from "next/navigation";
import { errorMessage } from "@/lib/format";

const BASE = "http://kdo.invalid";

/** Chemin interne normalisé, ou null s'il pourrait mener vers un autre site. */
function internal(s: string): string | null {
  // « /\site.fr » : les navigateurs lisent « \ » comme « / » ; pas de caractères de contrôle
  if (!s.startsWith("/") || s.length > 500 || /[\\\x00-\x1f\x7f]/.test(s)) return null;
  try {
    const url = new URL(s, BASE);
    // « /a/../..//site.fr » se normalise en « //site.fr » : refusé
    if (url.origin !== BASE || url.pathname.startsWith("//")) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

/** N'accepte que des chemins internes pour éviter les redirections ouvertes. */
export function safePath(p: FormDataEntryValue | null | undefined, fallback = "/"): string {
  return (typeof p === "string" && internal(p)) || fallback;
}

function withParam(path: string, key: string, value: string): string {
  const url = new URL(internal(path) ?? "/", BASE);
  url.searchParams.delete("erreur");
  url.searchParams.delete("ok");
  url.searchParams.set(key, value);
  return url.pathname + url.search + url.hash;
}

export function redirectError(path: string, message: string): never {
  redirect(withParam(path, "erreur", message));
}

export function redirectOk(path: string, message: string): never {
  redirect(withParam(path, "ok", message));
}

/**
 * Exécute une opération en base ; en cas d'erreur, revient sur `back`
 * avec un message lisible.
 */
export async function attempt<T>(back: string, op: () => Promise<T>): Promise<T> {
  try {
    return await op();
  } catch (e) {
    redirectError(back, errorMessage(e));
  }
}
