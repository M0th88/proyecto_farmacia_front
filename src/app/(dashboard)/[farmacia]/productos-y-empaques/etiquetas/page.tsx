import { redirect } from "next/navigation";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";

type Props = PharmacyParams & {
  searchParams: Promise<{ producto?: string | string[] }>;
};

export default async function EtiquetasRedirect({
  params,
  searchParams,
}: Props) {
  const pharmacy = await resolvePharmacy(params);
  const { producto } = await searchParams;
  const query =
    typeof producto === "string" ? `?${new URLSearchParams({ producto })}` : "";

  redirect(`/${pharmacy}/generador-de-etiquetas${query}`);
}
