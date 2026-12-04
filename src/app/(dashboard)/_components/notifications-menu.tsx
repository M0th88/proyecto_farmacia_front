"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronRight, CircleAlert } from "lucide-react";
import Link from "next/link";
import { LoadingLines } from "@/components/section-loading";
import type { Pharmacy } from "@/lib/auth/pharmacies";
import type { Notificacion } from "@/lib/types/notificaciones";
import styles from "./notifications-menu.module.css";

export function NotificationsMenu({
  pharmacy,
  userId,
}: {
  pharmacy: Pharmacy;
  userId: number;
}) {
  const { data, isError, isPending, refetch } = useQuery({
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
            <span className={styles.badge} aria-hidden="true">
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
            <>
              <p className={styles.status} role="status">
                No se pudieron cargar las alertas.
              </p>
              <DropdownMenu.Item
                className={styles.item}
                onSelect={(event) => {
                  event.preventDefault();
                  void refetch();
                }}
              >
                Reintentar
              </DropdownMenu.Item>
            </>
          ) : data?.length === 0 ? (
            <p className={styles.status}>No tienes alertas vigentes.</p>
          ) : (
            data?.map(({ ruta, titulo, cantidad, prioridad }) => (
              <DropdownMenu.Item key={ruta} asChild>
                <Link
                  className={styles.item}
                  href={`/${pharmacy}${ruta}`}
                  data-priority={prioridad}
                >
                  <CircleAlert
                    size={18}
                    className={styles.alertIcon}
                    aria-hidden="true"
                  />
                  <span>{titulo}</span>
                  <strong>{cantidad}</strong>
                  <ChevronRight size={15} aria-hidden="true" />
                </Link>
              </DropdownMenu.Item>
            ))
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
