"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBackHref } from "@/hooks/useBackHref";

/** Lien vers la page d'où l'on vient, avec son onglet et ses filtres. */
export default function BackLink() {
  const pathname = usePathname();
  const href = useBackHref();

  // Rien sur l'accueil ; les étapes de vérification ont leur propre lien
  if (!href || pathname === "/" || /^\/auth\/(reset-password|verify-email)/.test(pathname)) return null;

  return (
    <div className="w-full max-w-[1280px] mx-auto px-6 py-3">
      <Link
        href={href}
        className="inline-block text-[0.82rem] text-[var(--text-muted)] no-underline hover:text-[var(--text-secondary)]"
      >
        ← Retour
      </Link>
    </div>
  );
}
