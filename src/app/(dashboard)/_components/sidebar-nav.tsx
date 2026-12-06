"use client";

import {
  ChartColumnIncreasing,
  ChevronDown,
  HeartPulse,
  House,
  Package,
  PackageX,
  Settings2,
  Warehouse,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { type Pharmacy, pharmacies } from "@/lib/auth/pharmacies";
import {
  canAccessSection,
  type PharmacySection,
  type PrivatePermission,
} from "@/lib/private/permissions";
import styles from "./app-shell.module.css";

function EnlaceMenu({ children, ...props }: ComponentProps<typeof Link>) {
  const [intencion, setIntencion] = useState(false);
  return (
    <Link
      {...props}
      prefetch={intencion ? null : false}
      onMouseEnter={() => setIntencion(true)}
      onFocus={() => setIntencion(true)}
      onTouchStart={() => setIntencion(true)}
    >
      {children}
    </Link>
  );
}

const shortcuts = [{ label: "Panel", href: "/panel", icon: House }] as const;

type NavLink = {
  label: string;
  href: PharmacySection | "/programas";
  solo?: Pharmacy;
};
type NavGroup = {
  label: string;
  icon: typeof House;
  links: NavLink[];
  solo?: Pharmacy;
};

const groups: NavGroup[] = [
  {
    label: "Dispensación CESFAM",
    icon: HeartPulse,
    solo: "asistencial",
    links: [
      { label: "Dispensación", href: "/dispensacion" },
      { label: "Pacientes", href: "/pacientes" },
      { label: "Programas de Salud", href: "/programas" },
      { label: "Remesas CENABAST", href: "/remesas" },
    ],
  },
  {
    label: "Almacén",
    icon: Warehouse,
    links: [
      { label: "Stocks y Lotes", href: "/stocks-y-lotes" },
      {
        label: "Generador de etiquetas",
        href: "/generador-de-etiquetas",
      },
      { label: "Otros Productos", href: "/otros-productos" },
      { label: "Sucursales y Ubicaciones", href: "/sucursales-y-ubicaciones" },
      { label: "Cadena de frío", href: "/cadena-de-frio" },
      {
        label: "Devoluciones de clientes",
        href: "/devoluciones-de-clientes",
        solo: "privada",
      },
      { label: "Cuarentena Sanitaria", href: "/cuarentena-sanitaria" },
      {
        label: "Cuarentena Transitoria",
        href: "/cuarentena-transitoria",
      },
    ],
  },
  {
    label: "Segregación de Productos",
    icon: PackageX,
    links: [
      { label: "Segregar Productos", href: "/segregar-productos" },
      { label: "Productos Vencidos", href: "/productos-vencidos" },
      { label: "Retiro de Mercado", href: "/retiro-de-mercado" },
      { label: "Productos Rechazados", href: "/productos-rechazados" },
      {
        label: "Devoluciones a Proveedor",
        href: "/devoluciones-a-proveedor",
      },
    ],
  },
  {
    label: "Catálogo y proveedores",
    icon: Package,
    links: [
      { label: "Productos y Empaques", href: "/productos-y-empaques" },
      { label: "Proveedores", href: "/proveedores" },
      { label: "Compras", href: "/compras" },
      { label: "Convenios", href: "/convenios", solo: "privada" },
      { label: "Marcas", href: "/marcas" },
    ],
  },
  {
    label: "Administrador",
    icon: Settings2,
    links: [
      { label: "Usuarios", href: "/usuarios" },
      { label: "Roles", href: "/roles" },
    ],
  },
  {
    label: "Reportes Generales",
    icon: ChartColumnIncreasing,
    links: [
      { label: "Auditoría FEFO", href: "/auditoria-fefo" },
      { label: "Auditoría de accesos", href: "/auditoria-de-accesos" },
      { label: "Inventario Histórico", href: "/inventario-historico" },
      { label: "Historial y Reportes", href: "/historial-y-reportes" },
      { label: "Contingencia", href: "/contingencia" },
      { label: "Farmacovigilancia", href: "/farmacovigilancia" },
      { label: "Caja del Día", href: "/caja-del-dia" },
      { label: "Recetas", href: "/recetas", solo: "privada" },
      {
        label: "Libro de Controlados",
        href: "/libro-controlados",
        solo: "privada",
      },
    ],
  },
] as const;

export function SidebarNav({
  pharmacy,
  permissions,
  onNavigate,
}: {
  pharmacy: Pharmacy;
  permissions: PrivatePermission[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  const canOpen = ({ href, solo }: NavLink) =>
    (!solo || solo === pharmacy) &&
    (href === "/programas" || canAccessSection(permissions, href));
  const visibleGroups = groups
    .filter(({ solo }) => !solo || solo === pharmacy)
    .map((group) => ({ ...group, links: group.links.filter(canOpen) }))
    .filter(({ links }) => links.length > 0);
  const isActive = (href: string) => {
    const path = `/${pharmacy}${href}`;
    return pathname === path || pathname.startsWith(`${path}/`);
  };

  useEffect(() => {
    const activeLink = nav.current?.querySelector('[aria-current="page"]');
    const group = activeLink?.closest("details");
    if (group) group.open = true;
  }, [pathname]);

  return (
    <nav
      ref={nav}
      className={styles.sidebarNav}
      aria-label={`Secciones de ${pharmacies[pharmacy].name}`}
    >
      <ul className={styles.sidebarList}>
        {shortcuts.filter(canOpen).map(({ label, href, icon: Icon }) => (
          <li key={href}>
            <EnlaceMenu
              href={`/${pharmacy}${href}`}
              className={styles.sidebarLink}
              aria-current={isActive(href) ? "page" : undefined}
              onNavigate={onNavigate}
            >
              <Icon size={18} aria-hidden="true" />
              {label}
            </EnlaceMenu>
          </li>
        ))}
        {visibleGroups.map(({ label, icon: Icon, links }) => (
          <li key={label} className={styles.sidebarGroup}>
            <details open>
              <summary
                className={styles.sidebarGroupToggle}
                data-active={links.some(({ href }) => isActive(href))}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
                <ChevronDown
                  size={15}
                  className={styles.sidebarChevron}
                  aria-hidden="true"
                />
              </summary>
              <ul className={styles.sidebarGroupList}>
                {links.map(({ href, label }) => (
                  <li key={href}>
                    <EnlaceMenu
                      href={`/${pharmacy}${href}`}
                      className={styles.sidebarLink}
                      aria-current={isActive(href) ? "page" : undefined}
                      onNavigate={onNavigate}
                    >
                      {label}
                    </EnlaceMenu>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </nav>
  );
}
