import { Settings } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import styles from "@/components/admin-table.module.css";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { isSuperAdmin } from "@/lib/auth/identity";
import { pharmacies } from "@/lib/auth/pharmacies";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { requirePharmacyUser } from "@/lib/auth/session";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { ProfilePhotoForm } from "./_components/profile-photo-form";
import ProfileLoading from "./loading";
import profileStyles from "./mi-perfil.module.css";

export const instant = false;

async function ProfileContent({ params }: PharmacyParams) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacyUser(pharmacy);
  const branch =
    pharmacy === "privada" && user.sucursalId
      ? await prismaPrivada.sucursal.findUnique({
          where: { id: user.sucursalId },
          select: { nombre: true },
        })
      : null;
  const name = [user.nombre, user.apellido].filter(Boolean).join(" ");
  const details = [
    ["Nombre", name],
    ["Correo electrónico", user.email],
    ["RUT", user.rut],
    ["Rol", isSuperAdmin(user) ? "Superadministrador" : user.rol.nombre],
    ["Farmacia", pharmacies[pharmacy].name],
    ...(pharmacy === "privada"
      ? [["Sucursal", branch?.nombre ?? "Sin sucursal asignada"]]
      : []),
  ];

  return (
    <section className={`${styles.page} ${profileStyles.page}`}>
      <h1 className={styles.title}>
        Mi perfil
        <AyudaModulo modulo="mi-perfil" />
      </h1>
      <div className={`${styles.card} ${profileStyles.card}`}>
        <ProfilePhotoForm
          name={name}
          pharmacy={pharmacy}
          version={user.fotoPerfilVersion}
        />
        <dl className={profileStyles.details}>
          {details.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div>
          <Link
            className={styles.actionLink}
            href={`/${pharmacy}/configuracion`}
          >
            <Settings size={16} aria-hidden="true" />
            Editar datos de la cuenta
          </Link>
        </div>
      </div>
    </section>
  );
}

export default function ProfilePage({ params }: PharmacyParams) {
  return (
    <Suspense fallback={<ProfileLoading />}>
      <ProfileContent params={params} />
    </Suspense>
  );
}
