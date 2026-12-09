-- =====================================================================
-- Sécurité : limitation des tentatives de connexion (force brute).
--   * une ligne par échec, identifiée par une empreinte SHA-256
--     (de l'identifiant saisi ou de l'adresse IP : jamais en clair)
--   * lignes de plus d'une heure supprimées à chaque tentative : la table reste minuscule
--   * jamais accessible à kdo_user (lue et écrite par l'application en accès propriétaire)
-- =====================================================================

create table public.login_attempts (
  key          text not null,
  attempted_at timestamptz not null default now()
);
create index login_attempts_key_idx on public.login_attempts (key, attempted_at);

alter table public.login_attempts enable row level security;
revoke all on public.login_attempts from public, kdo_user;
-- Aucune politique : kdo_user n'y a aucun accès.

-- Sessions expirées : on fait le ménage (elles ne servent plus à rien).
delete from public.sessions where expires_at < now();
