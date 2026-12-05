"use client";
import { HeartPulse, ShoppingCart } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { type Pharmacy, pharmacies } from "@/lib/auth/pharmacies";
import styles from "./app-shell.module.css";
import { AppSidebarTrigger } from "./app-sidebar-trigger";
import { LogoutButton } from "./logout-button";
import { NotificationsMenu } from "./notifications-menu";
export type DashboardUser = {
  id: number;
  name: string;
  role: string;
  photoVersion: string | null;
  canSwitchPharmacy?: boolean;
};

type Props = {
  selected: Pharmacy;
  canUsePos: boolean;
  user?: DashboardUser;
  sidebarOpen: boolean;
  mobileOpen: boolean;
  toggleSidebar: () => void;
};
export function AppNavbar({
  selected,
  canUsePos,
  user,
  sidebarOpen,
  mobileOpen,
  toggleSidebar,
}: Props) {
  const pharmacy = pharmacies[selected];
  const pathname = usePathname();
  const { href, label } = pharmacy.operation;
  const OperationIcon = selected === "privada" ? ShoppingCart : HeartPulse;
  const [navOpen, setNavOpen] = useState(false);
  const navTrigger = useRef<HTMLButtonElement>(null);
  const navMenu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!navOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!navMenu.current?.contains(event.target as Node)) setNavOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNavOpen(false);
        navTrigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [navOpen]);
  return (
    <header
      className={styles.navbar}
      aria-label={`Navegación de ${pharmacy.name}`}
    >
      <div className={styles.navbarStart}>
        <AppSidebarTrigger
          sidebarOpen={sidebarOpen}
          mobileOpen={mobileOpen}
          toggleSidebar={toggleSidebar}
        />
        <Link
          href="/"
          aria-label="Volver a la selección de farmacia"
          className={styles.brand}
        >
          <Image
            src="/inacap.svg"
            alt="INACAP"
            width={567}
            height={153}
            className={styles.logo}
            loading="eager"
          />
        </Link>
        <span className={styles.activePharmacy}>{pharmacy.name}</span>
      </div>
      <div className={styles.navbarEnd}>
        {canUsePos && (
          <Link
            href={href}
            className={styles.posLink}
            aria-current={pathname === href ? "page" : undefined}
          >
            <OperationIcon size={18} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        )}
        {user && <NotificationsMenu pharmacy={selected} userId={user.id} />}
        <div
          ref={navMenu}
          className={styles.navMenu}
          onBlur={(event) => {
            if (
              !event.currentTarget.contains(event.relatedTarget as Node | null)
            )
              setNavOpen(false);
          }}
        >
          <button
            ref={navTrigger}
            type="button"
            className={styles.pharmacyButton}
            onClick={() => setNavOpen((open) => !open)}
            aria-label={
              user
                ? `Opciones de perfil de ${user.name}`
                : `Opciones de ${pharmacy.name}`
            }
            aria-expanded={navOpen}
            aria-controls="pharmacy-nav-options"
          >
            <span className={styles.profile}>
              <span className={styles.pharmacyName}>
                {user?.name ?? pharmacy.name}
              </span>
              <span className={styles.role}>{user?.role ?? pharmacy.name}</span>
            </span>
            <ProfileAvatar
              name={user?.name ?? pharmacy.name}
              pharmacy={selected}
              version={user?.photoVersion}
              size={40}
              className={styles.avatar}
            />
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
              className={`${styles.profileChevron} ${navOpen ? styles.chevronOpen : ""}`}
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          {navOpen && (
            <nav
              id="pharmacy-nav-options"
              aria-label="Opciones de farmacia"
              className={styles.dropdown}
            >
              <p className={styles.dropdownIdentity}>
                {user?.name ?? pharmacy.name}
                <small>{user?.role ?? pharmacy.name}</small>
              </p>
              {user && (
                <Link
                  href={`/${selected}/mi-perfil`}
                  onClick={() => setNavOpen(false)}
                >
                  Ver mi perfil
                </Link>
              )}
              {user?.canSwitchPharmacy && (
                <Link
                  href={`/${selected === "privada" ? "asistencial" : "privada"}`}
                  onClick={() => setNavOpen(false)}
                >
                  Cambiar de farmacia
                </Link>
              )}
              {
                <Link
                  href={`/${selected}/configuracion`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setNavOpen(false)}
                >
                  Configuración
                </Link>
              }
              <LogoutButton pharmacy={selected} />
            </nav>
          )}
        </div>
      </div>
    </header>
  );
}
