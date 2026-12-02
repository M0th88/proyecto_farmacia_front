"use client";
import { useQueryClient } from "@tanstack/react-query";
import { DeleteRecordDialog } from "@/components/delete-record-dialog";
import { usePharmacy } from "@/components/pharmacy-provider";
import type { User } from "@/lib/types/usuarios-y-roles";
import { deleteUser, rolesQueryKey, usersQueryKey } from "../actions";

export function DeleteUserDialog({
  user,
  onClose,
}: {
  user: User | null;
  onClose: () => void;
}) {
  const pharmacy = usePharmacy();
  const client = useQueryClient();
  if (!user) return null;
  const name = [user.nombre, user.apellido].filter(Boolean).join(" ");
  return (
    <DeleteRecordDialog
      title="Eliminar usuario"
      description={`¿Estás seguro de eliminar el perfil de ${name}? Esta acción es permanente. Puedes cambiar su estado a Inactivo para conservar el perfil sin permitir acceso.`}
      onClose={onClose}
      onDelete={async (password) => {
        await deleteUser(pharmacy, user.id, password);
        await Promise.all([
          client.invalidateQueries({ queryKey: usersQueryKey }),
          client.invalidateQueries({ queryKey: rolesQueryKey }),
        ]);
      }}
    />
  );
}
