import type { NextConfig } from "next";

/** En-têtes de sécurité de toutes les réponses (la CSP, qui change à chaque requête, est posée par src/proxy.ts). */
const securityHeaders = [
  // Le site ne peut pas être affiché dans un cadre d'un autre site (clickjacking)
  { key: "X-Frame-Options", value: "DENY" },
  // Le navigateur ne devine pas le type d'un fichier (une photo reste une photo)
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Les adresses (qui peuvent contenir un lien d'invitation) ne sont jamais transmises aux autres sites
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // HTTPS obligatoire (seulement en ligne : pas en local, en http)
  ...(process.env.VERCEL ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Ancienne adresse de « J'offre »
  async redirects() {
    return [{ source: "/mes-cadeaux", destination: "/j-offre", permanent: true }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
