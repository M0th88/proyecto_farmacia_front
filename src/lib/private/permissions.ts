export const operationalPermissions = [
  { key: "fefo_excepcion", label: "Autorizar excepción FEFO" },
  { key: "inventario_liberar", label: "Conciliar y liberar inventario" },
  { key: "inventario_configurar", label: "Configurar sucursales y alertas" },
  { key: "ventas_anular", label: "Anular ventas" },
  { key: "devoluciones", label: "Registrar devoluciones" },
  { key: "recetas_validar", label: "Revisar recetas en el POS" },
  { key: "adjuntos_protegidos", label: "Acceder a adjuntos protegidos" },
  { key: "ram_gestionar", label: "Gestionar sospechas de RAM" },
  {
    key: "controlados_firmar",
    label: "Firmar y ajustar el libro de controlados (Químico Farmacéutico)",
  },
] as const;

export const PRIVATE_SECTIONS = [
  { key: "inicio", label: "Panel", href: "/panel" },
  { key: "pos", label: "POS", href: "/punto-de-venta" },
  {
    key: "catalogo",
    label: "Productos y Empaques",
    href: "/productos-y-empaques",
  },
  {
    key: "inventario",
    label: "Stocks y Lotes",
    href: "/stocks-y-lotes",
  },
  { key: "proveedores", label: "Proveedores", href: "/proveedores" },
  { key: "compras", label: "Compras", href: "/compras" },
  { key: "caja", label: "Caja del Día", href: "/caja-del-dia" },
  { key: "recetas", label: "Recetas", href: "/recetas" },
  { key: "convenios", label: "Convenios", href: "/convenios" },
  {
    key: "controlados",
    label: "Libro de Controlados",
    href: "/libro-controlados",
  },
  { key: "ventas", label: "Historial", href: "/historial-y-reportes" },
  {
    key: "farmacovigilancia",
    label: "Farmacovigilancia",
    href: "/farmacovigilancia",
  },
  {
    key: "contingencia",
    label: "Conciliar operaciones de contingencia",
    href: "/contingencia",
  },
  {
    key: "auditoria_accesos",
    label: "Auditoría de accesos",
    href: "/auditoria-de-accesos",
  },
  {
    key: "indicadores",
    label: "Reportes",
    href: "/historial-y-reportes",
  },
  {
    key: "usuarios",
    label: "Usuarios",
    href: "/usuarios",
  },
  { key: "roles", label: "Roles", href: "/roles" },
] as const;
export type PrivatePermission =
  | (typeof PRIVATE_SECTIONS)[number]["key"]
  | (typeof operationalPermissions)[number]["key"];
export const ALL_PRIVATE_PERMISSIONS = [
  ...PRIVATE_SECTIONS.map((s) => s.key),
  ...operationalPermissions.map((p) => p.key),
];
type Role = { nombre: string; permisos: string[] };

export function roleHasPermission(role: Role, permiso: PrivatePermission) {
  return (
    role.nombre === "Administrador" ||
    (permiso !== "usuarios" &&
      permiso !== "roles" &&
      role.permisos.includes(permiso))
  );
}

export function rolePermissions(role: Role) {
  return ALL_PRIVATE_PERMISSIONS.filter((permission) =>
    roleHasPermission(role, permission),
  );
}

const sectionPermissions = {
  "/panel": ["inicio"],
  "/punto-de-venta": ["pos"],
  "/dispensacion": ["pos"],
  "/pacientes": ["pos"],
  "/remesas": ["inventario"],
  "/productos-y-empaques": ["catalogo"],
  "/generador-de-etiquetas": ["catalogo"],
  "/marcas": ["catalogo"],
  "/stocks-y-lotes": ["inventario"],
  "/otros-productos": ["inventario"],
  "/sucursales-y-ubicaciones": ["inventario"],
  "/cadena-de-frio": ["inventario"],
  "/cuarentena-sanitaria": ["inventario"],
  "/cuarentena-transitoria": ["inventario"],
  "/segregar-productos": ["inventario"],
  "/productos-vencidos": ["inventario"],
  "/retiro-de-mercado": ["inventario"],
  "/productos-rechazados": ["inventario"],
  "/devoluciones-a-proveedor": ["inventario"],
  "/devoluciones-de-clientes": ["ventas", "devoluciones"],
  "/proveedores": ["proveedores"],
  "/compras": ["compras"],
  "/caja-del-dia": ["caja"],
  "/historial-y-reportes": [
    "ventas",
    "indicadores",
    "inventario",
    "recetas",
    "controlados",
    "controlados_firmar",
  ],
  "/recetas": ["recetas", "controlados", "pos"],
  "/convenios": ["convenios"],
  "/libro-controlados": ["controlados", "controlados_firmar"],
  "/auditoria-fefo": ["indicadores"],
  "/farmacovigilancia": ["farmacovigilancia", "ram_gestionar"],
  "/contingencia": ["contingencia"],
  "/auditoria-de-accesos": ["auditoria_accesos"],
  "/inventario-historico": ["indicadores"],
  "/usuarios": ["usuarios"],
  "/roles": ["roles"],
} satisfies Record<string, PrivatePermission[]>;

export type PharmacySection = keyof typeof sectionPermissions;

export function canAccessSection(
  permissions: readonly PrivatePermission[],
  section: PharmacySection,
) {
  return sectionPermissions[section].some((permission) =>
    permissions.includes(permission),
  );
}
