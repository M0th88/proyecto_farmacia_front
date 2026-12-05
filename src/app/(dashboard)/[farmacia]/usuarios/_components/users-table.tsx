"use client";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import styles from "@/components/admin-table.module.css";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { DataTable } from "@/components/data-table";
import { usePharmacy } from "@/components/pharmacy-provider";
import type { User } from "@/lib/types/usuarios-y-roles";
import { listUserBranches, listUsers, usersQueryKey } from "../actions";
import { createColumns } from "./columns";
import { DeleteUserDialog } from "./delete-user-dialog";
import { NewUserDialog } from "./new-user-dialog";
import { UserDetailsDialog } from "./user-details-dialog";

export function UsersTable({ currentUserId }: { currentUserId: number }) {
  const pharmacy = usePharmacy();
  const [viewedUser, setViewedUser] = useState<User | null>(null);
  const [deletedUser, setDeletedUser] = useState<User | null>(null);
  const [sinSucursal, setSinSucursal] = useState(false);
  const branches = useQuery({
    queryKey: ["user-branches", pharmacy],
    queryFn: () => listUserBranches(pharmacy),
    enabled: pharmacy === "privada",
  });
  const branchNames = useMemo(
    () =>
      Object.fromEntries(
        (branches.data ?? []).map((branch) => [branch.id, branch.nombre]),
      ),
    [branches.data],
  );
  const columns = useMemo(
    () =>
      createColumns({
        currentUserId,
        showBranch: pharmacy === "privada",
        branchNames,
        onView: setViewedUser,
        onDelete: setDeletedUser,
      }),
    [currentUserId, pharmacy, branchNames],
  );
  return (
    <section className={styles.page}>
      <h1 className={styles.title}>
        Usuarios
        <AyudaModulo modulo="usuarios" />
      </h1>
      {pharmacy === "privada" && (
        <label className={styles.inline}>
          <input
            type="checkbox"
            checked={sinSucursal}
            onChange={(event) => setSinSucursal(event.target.checked)}
          />
          Mostrar solo usuarios sin sucursal asignada
        </label>
      )}
      <DataTable<User>
        columns={columns}
        queryKey={[
          ...usersQueryKey,
          currentUserId,
          ...(sinSucursal ? ["sin-sucursal"] : []),
        ]}
        queryFn={(options) => listUsers(pharmacy, options, sinSucursal)}
        placeholder="Filtrar por nombre, apellido, correo, RUT, teléfono o rol"
        emptyTitle={
          sinSucursal
            ? "No hay usuarios pendientes de asignación."
            : "No hay usuarios registrados. Crea un usuario para comenzar."
        }
        createButton={<NewUserDialog currentUserId={currentUserId} />}
        getRowId={(user) => String(user.id)}
      />
      <UserDetailsDialog
        user={viewedUser}
        branchNames={branchNames}
        onClose={() => setViewedUser(null)}
      />
      <DeleteUserDialog
        user={deletedUser}
        onClose={() => setDeletedUser(null)}
      />
    </section>
  );
}
