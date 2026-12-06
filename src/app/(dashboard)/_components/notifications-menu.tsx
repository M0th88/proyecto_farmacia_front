"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  ChevronRight,
  CircleAlert,
  Clock3,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { LoadingLines } from "@/components/section-loading";
import type { Pharmacy } from "@/lib/auth/pharmacies";
import type { Notificacion } from "@/lib/types/notificaciones";
import styles from "./notifications-menu.module.css";

const priorities = [
  { value: "alta", label: "Prioridad alta", icon: CircleAlert },
  { value: "normal", label: "Seguimiento", icon: Clock3 },
] as const;

const updateTime = new Intl.DateTimeFormat("es-CL", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Santiago",
});

export function NotificationsMenu({
  pharmacy,
  userId,
}: {
  pharmacy: Pharmacy;
  userId: number;
}) {
  const { data, dataUpdatedAt, isError, isFetching, isPending, refetch } =
    useQuery({
      queryKey: ["notificaciones", pharmacy, userId],
      queryFn: async ({ signal }): Promise<Notificacion[]> => {
        const response = await fetch(`/api/${pharmacy}/notificaciones`, {
          cache: "no-store",
          signal,
        });
        if (!response.ok)
          throw new Error("No se pudieron cargar las notificaciones.");
        return response.json();
      },
      gcTime: 0,
      staleTime: 60_000,
      refetchInterval: 120_000,
      retry: false,
    });
  const count = isError
    ? 0
    : (data?.reduce((total, alert) => total + alert.cantidad, 0) ?? 0);
  const hasHighPriority =
    !isError && data?.some(({ prioridad }) => prioridad === "alta");
  return (
    <DropdownMenu.Root
      modal={false}
      onOpenChange={(open) => {
        if (open) void refetch();
      }}
    >
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className={styles.trigger}
          aria-label={
            count
              ? `Notificaciones (${count} alertas vigentes)`
              : "Notificaciones"
          }
        >
          <Bell size={21} aria-hidden="true" />
          {count > 0 && (
            <span
              className={styles.badge}
              data-urgent={hasHighPriority}
              aria-hidden="true"
            >
              {count > 99 ? "99+" : count}
            </span>
          )}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className={styles.content}
          align="end"
          sideOffset={14}
          collisionPadding={12}
          aria-label="Notificaciones"
        >
          <DropdownMenu.Label className={styles.heading}>
            Notificaciones
          </DropdownMenu.Label>
          {isPending && (
            <div
              className={styles.status}
              role="status"
              aria-label="Cargando alertas"
            >
              <LoadingLines />
            </div>
          )}
          {isError ? (
            <p className={styles.status} role="status">
              No se pudieron cargar las alertas.
            </p>
          ) : data?.length === 0 ? (
            <p className={styles.status} role="status">
              No tienes alertas vigentes.
            </p>
          ) : (
            priorities.map(({ value, label, icon: Icon }) => {
              const alerts = data?.filter(
                ({ prioridad }) => prioridad === value,
              );
              if (!alerts?.length) return null;
              return (
                <DropdownMenu.Group
                  key={value}
                  aria-label={label}
                  data-priority={value}
                >
                  <DropdownMenu.Label className={styles.groupLabel}>
                    {label}
                  </DropdownMenu.Label>
                  {alerts.map(
                    ({ ruta, titulo, descripcion, detalle, cantidad }) => (
                      <DropdownMenu.Item key={ruta} asChild>
                        <Link
                          className={styles.item}
                          href={`/${pharmacy}${ruta}`}
                        >
                          <Icon
                            size={18}
                            className={styles.alertIcon}
                            aria-hidden="true"
                          />
                          <span className={styles.itemText}>
                            <strong>{titulo}</strong>
                            <span>{descripcion}</span>
                            {detalle && (
                              <span className={styles.detail}>{detalle}</span>
                            )}
                          </span>
                          <span className={styles.quantity}>{cantidad}</span>
                          <ChevronRight size={15} aria-hidden="true" />
                        </Link>
                      </DropdownMenu.Item>
                    ),
                  )}
                </DropdownMenu.Group>
              );
            })
          )}
          {!isPending && (
            <div className={styles.footer}>
              <span className={styles.updated} role="status">
                {isFetching
                  ? "Actualizando…"
                  : !isError &&
                    `Actualizado a las ${updateTime.format(dataUpdatedAt)}`}
              </span>
              <DropdownMenu.Item
                className={styles.refresh}
                disabled={isFetching}
                onSelect={(event) => {
                  event.preventDefault();
                  void refetch();
                }}
              >
                <RefreshCw size={14} aria-hidden="true" />
                {isError ? "Reintentar" : "Actualizar"}
              </DropdownMenu.Item>
            </div>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
