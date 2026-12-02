"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { DeleteRecordDialog } from "@/components/delete-record-dialog";
import { usePharmacy } from "@/components/pharmacy-provider";
import type { Role } from "@/lib/types/usuarios-y-roles";
import { rolesQueryKey } from "../../usuarios/actions";
import { deleteRole, rolesTableQueryKey } from "../actions";

export function DeleteRoleDialog({
  role,
  onClose,
}: {
  role: Role | null;
  onClose: () => void;
}) {
  const pharmacy = usePharmacy();
  const client = useQueryClient();
  const router = useRouter();
  if (!role) return null;
  return (
    <DeleteRecordDialog
      title="Eliminar rol"
      description={`¿Estás seguro de eliminar el rol ${role.nombre}? Esta acción es permanente. Solo puedes eliminar roles sin usuarios asignados.`}
      onClose={onClose}
      onDelete={async (password) => {
        await deleteRole(pharmacy, role.id, password);
        await Promise.all([
          client.invalidateQueries({ queryKey: rolesTableQueryKey }),
          client.invalidateQueries({ queryKey: rolesQueryKey }),
        ]);
        router.refresh();
      }}
    />
  );
}
