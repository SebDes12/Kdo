import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { SESSION_COOKIE } from "@/lib/auth-cookie";
import type { Sql } from "@/lib/db";

const SESSION_DAYS = 180;

function scryptAsync(password: string, salt: Buffer, length: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, length, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, salt, hash] = stored.split("$");
  if (algo !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await scryptAsync(password, Buffer.from(salt, "base64"), expected.length);
  return timingSafeEqual(actual, expected);
}

/**
 * Empreinte d'un mot de passe inexistant : vérifiée quand l'identifiant est inconnu,
 * pour que la réponse prenne autant de temps (on ne devine pas qui a un compte).
 */
let dummyHash: Promise<string> | undefined;
export async function verifyAgainstNothing(password: string): Promise<false> {
  dummyHash ??= hashPassword(randomToken());
  await verifyPassword(password, await dummyHash);
  return false;
}

export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Jeton aléatoire (invitations, liens de réinitialisation, sessions). */
export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Crée une session pour le membre et pose le cookie (dans une action serveur). */
export async function startSession(q: Sql, memberId: string): Promise<void> {
  const token = randomToken();
  await q(
    `insert into sessions (token_hash, member_id, expires_at)
     values ($1, $2, now() + make_interval(days => $3))`,
    [sha256(token), memberId, SESSION_DAYS],
  );
  await q("delete from sessions where member_id = $1 and expires_at < now()", [memberId]);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
}

/** Empreinte du jeton de session présent dans les cookies, ou null. */
export async function sessionTokenHash(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? sha256(token) : null;
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

// ------------------------------------------------------------ Force brute

const WINDOW_MINUTES = 15;
/** Échecs tolérés sur 15 minutes, par identifiant et par adresse IP. */
const MAX_FAILURES = { key: 8, ip: 30 };

export const TOO_MANY_ATTEMPTS = `Trop de tentatives : réessaie dans ${WINDOW_MINUTES} minutes`;

/** Adresse IP du visiteur (posée par Vercel), ou null. */
async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}

/**
 * Clés de limitation d'une tentative : l'identifiant visé (ex. « login:papa@x.fr »)
 * et l'adresse IP. Seules leurs empreintes sont stockées.
 */
export async function attemptKeys(target: string): Promise<{ key: string; ip: string | null }> {
  const ip = await clientIp();
  return { key: sha256(target), ip: ip ? sha256("ip:" + ip) : null };
}

/** Vrai si l'identifiant ou l'adresse IP a dépassé le nombre d'échecs autorisés. */
export async function isThrottled(q: Sql, keys: { key: string; ip: string | null }): Promise<boolean> {
  await q("delete from login_attempts where attempted_at < now() - interval '1 hour'");
  const [row] = await q<{ by_key: number; by_ip: number }>(
    `select count(*) filter (where key = $1)::int as by_key,
            count(*) filter (where key = $2)::int as by_ip
     from login_attempts
     where key in ($1, $2) and attempted_at > now() - make_interval(mins => $3)`,
    [keys.key, keys.ip ?? "", WINDOW_MINUTES],
  );
  return row.by_key >= MAX_FAILURES.key || row.by_ip >= MAX_FAILURES.ip;
}

export async function recordFailure(q: Sql, keys: { key: string; ip: string | null }): Promise<void> {
  await q("insert into login_attempts (key) select unnest($1::text[])", [[keys.key, keys.ip].filter(Boolean)]);
}

/** Après une réussite : les échecs passés sur cet identifiant sont oubliés. */
export async function clearFailures(q: Sql, keys: { key: string }): Promise<void> {
  await q("delete from login_attempts where key = $1", [keys.key]);
}
