"use client";
import Link from "next/link";
import styles from "@/components/admin-table.module.css";
import { usePharmacy } from "@/components/pharmacy-provider";
import { Modal } from "@/components/ui/modal";
import type { User } from "@/lib/types/usuarios-y-roles";
import { formatUserDate } from "./columns";

export function UserDetailsDialog({
  user,
  branchNames,
  onClose,
}: {
  user: User | null;
  branchNames: Record<number, string>;
  onClose: () => void;
}) {
  const pharmacy = usePharmacy();
  return (
    <Modal
      open={!!user}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Detalle del usuario"
      description="Datos del perfil registrado en esta farmacia."
    >
      {user && (
        <>
          <dl className={styles.details}>
            {Object.entries({
              ID: user.id,
              Nombre: user.nombre,
              Apellido: user.apellido || "—",
              RUT: user.rut,
              Correo: user.email,
              Teléfono: user.telefono || "—",
              Rol: user.rol.nombre,
              ...(pharmacy === "privada"
                ? {
                    Sucursal:
                      user.rol.nombre === "Administrador"
                        ? "Todas"
                        : user.sucursalId
                          ? (branchNames[user.sucursalId] ??
                            `#${user.sucursalId}`)
                          : "Sin asignar",
                  }
                : {}),
              Estado: user.activo ? "Activo" : "Inactivo",
              Creado: formatUserDate(user.creadoEn),
              Actualizado: formatUserDate(user.actualizadoEn),
            }).map(([label, value]) => (
              <div key={label} style={{ display: "contents" }}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <Link
            className={styles.editLink}
            href={`/${pharmacy}/usuarios/editar?usuario=${user.id}`}
          >
            Editar usuario →
          </Link>
        </>
      )}
    </Modal>
  );
}
