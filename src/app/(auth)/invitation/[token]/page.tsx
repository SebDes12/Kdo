import Link from "next/link";
import type { Metadata } from "next";
import { acceptInvitation } from "@/app/actions/auth";
import { AuthCard, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { asAdmin } from "@/lib/db";
import { AccountFields } from "../../account-fields";

export const metadata: Metadata = { title: "Invitation" };

export default async function InvitationPage({ params }: PageProps<"/invitation/[token]">) {
  const { token } = await params;
  const [inv] = await asAdmin((q) =>
    q<{ creator: string | null; groups: string[] }>(
      `select m.display_name as creator,
              coalesce((select array_agg(g.name order by g.name) from invitation_groups ig
                        join groups g on g.id = ig.group_id where ig.token = i.token), '{}') as groups
       from invitations i
       left join members m on m.id = i.created_by
       where i.token = $1 and i.used_at is null and i.expires_at > now()`,
      [token],
    ),
  );
  if (!inv) {
    // Pourquoi ce lien est-il refusé ? Déjà utilisé (compte créé), vraiment périmé, ou introuvable.
    const [old] = await asAdmin((q) =>
      q<{ used: boolean; email: string | null }>(
        `select i.used_at is not null as used, a.email
         from invitations i left join accounts a on a.member_id = i.used_by where i.token = $1`,
        [token],
      ),
    );
    if (old?.used) {
      return (
        <AuthCard title="Ton compte est déjà créé 🎉">
          <Notice tone="info">
            Ce lien ne sert qu&apos;une seule fois, et il a déjà été utilisé. Connecte-toi avec ton e-mail et ton mot de passe.
          </Notice>
          {old.email && (
            <p className="mb-4 text-center text-sm">
              Ton e-mail : <strong className="break-all text-base">{old.email}</strong>
            </p>
          )}
          <Link
            href={old.email ? `/connexion?identifiant=${encodeURIComponent(old.email)}` : "/connexion"}
            className="btn-primary w-full"
          >
            Me connecter
          </Link>
        </AuthCard>
      );
    }
    return (
      <AuthCard title={old ? "Cette invitation n'est plus valable" : "Lien incomplet"}>
        <Notice tone="info">
          {old
            ? "Elle date de plus de 14 jours. Demande à la personne qui te l'a envoyée de t'en créer une nouvelle."
            : "Vérifie que le lien est copié en entier, ou demande-en un nouveau à la personne qui te l'a envoyé."}
        </Notice>
        <Link href="/connexion" className="btn-secondary w-full">J&apos;ai déjà un compte</Link>
      </AuthCard>
    );
  }
  const { creator, groups } = inv;

  return (
    <AuthCard
      title="Rejoins la famille 🎁"
      subtitle={`${creator ?? "Quelqu'un"} t'invite sur Kdo${
        groups.length ? ` (${groups.map((g) => `« ${g} »`).join(", ")})` : ""
      }.`}
    >
      <form action={acceptInvitation.bind(null, token)} className="space-y-4">
        <AccountFields />
        <SubmitButton className="btn-primary w-full" pendingText="Création…">Créer mon compte</SubmitButton>
        <p className="hint text-center">
          Ce lien ne sert qu&apos;une fois. Ensuite, tu te reconnectes avec ton e-mail et ton mot de passe.
        </p>
      </form>
      <p className="mt-4 text-center text-sm">
        <Link href="/connexion" className="font-semibold text-muted hover:text-ink">J&apos;ai déjà un compte</Link>
      </p>
    </AuthCard>
  );
}
