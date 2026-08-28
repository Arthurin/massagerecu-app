"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./layout.module.scss";

const ADMIN_LINKS = [
  {
    label: "Suivi clients et CC",
    href: "/admin/clients",
  },
  {
    label: "Historique CC",
    href: "/admin/cartes-cadeaux/historique",
  },
  {
    label: "Vente CC en physique",
    href: "/admin/cartes-cadeaux/vente-boutique",
  },
  {
    label: "Export livre recette",
    href: "/admin/livre-recettes/export",
  },
  {
    label: "Export newsletter",
    href: "/admin/newsletter/export",
  },
] as const;

function isActiveLink(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function AdminNavigation() {
  const pathname = usePathname();

  return (
    <nav className={styles.nav} aria-label="Navigation admin">
      <div className={styles.navInner}>
        <p className={styles.brand}>Admin Massage Reçu</p>
        <div className={styles.links}>
          {ADMIN_LINKS.map((link) => {
            const active = isActiveLink(pathname, link.href);

            return (
              <Link
                key={link.href}
                href={link.href}
                className={`${styles.link} ${active ? styles.linkActive : ""}`}
                aria-current={active ? "page" : undefined}
              >
                {link.label}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
