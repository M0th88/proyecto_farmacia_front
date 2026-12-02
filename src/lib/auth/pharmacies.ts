export const pharmacies = {
  privada: {
    name: "Farmacia Privada",
    operation: { href: "/privada/punto-de-venta", label: "POS" },
    cookie: "farmacia_privada_session",
    audience: "farmacia-privada",
  },
  asistencial: {
    name: "Farmacia Asistencial",
    operation: { href: "/asistencial/dispensacion", label: "Dispensación" },
    cookie: "farmacia_asistencial_session",
    audience: "farmacia-asistencial",
  },
} as const;

export type Pharmacy = keyof typeof pharmacies;
export function isPharmacy(value: string): value is Pharmacy {
  return value === "privada" || value === "asistencial";
}
