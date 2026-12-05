const identity = {
  changedIdentity: () => ({}),
  isReservedIdentity: () => false,
  identityExistsInOtherPharmacy: async () => false,
};

// Validation and API tests with simulated users; no real accounts are changed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(path, dependencies = {}) {
  const { outputText } = ts.transpileModule(
    readFileSync(new URL(path, import.meta.url), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  );
  const result = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (name) => dependencies[name] ?? require(name),
    result,
    result.exports,
  );
  return result.exports;
}
const validators = load("../src/lib/validation/user-fields.ts", {
  arktype: await import("arktype"),
});
const schemas = load("../src/lib/types/usuarios-y-roles.ts", {
  "@/lib/validation/user-fields": validators,
});
const { formatRut, mobilePhoneDigits } = load("../src/lib/user-input.ts");
assert.equal(formatRut("123456785"), "12.345.678-5");
assert.equal(formatRut("12.345.678-5"), "12.345.678-5");
assert.equal(formatRut("1234567k"), "1.234.567-K");
assert.equal(formatRut(""), "");
assert.equal(formatRut("1"), "1");
assert.equal(formatRut("12"), "1-2");
assert.equal(mobilePhoneDigits("+5691"), "1");
assert.equal(mobilePhoneDigits("+56912345678"), "12345678");
assert.equal(mobilePhoneDigits("12345678"), "12345678");
assert.equal(mobilePhoneDigits("+56 9 1234 5678"), "12345678");
assert.equal(mobilePhoneDigits("1234567890"), "12345678");
assert.equal(mobilePhoneDigits(""), "");
const profile = {
  nombre: "Prueba",
  apellido: "Temporal",
  rut: "12.345.678-5",
  email: "VALIDO@EXAMPLE.CL",
  telefono: "+56 9 1234 5678",
  rolId: 2,
  sucursalId: 1,
  activo: true,
  password: "Clave1!a",
};
const parse = (changes) =>
  schemas.userCreateProfileSchema.safeParse({ ...profile, ...changes });
assert.equal(parse({}).success, true);
assert.equal(parse({}).data.email, "valido@example.cl");
assert.equal(parse({}).data.telefono, "+56912345678");
for (const rut of [
  "",
  "12345678-5",
  "12x345x678-5",
  "12.345.678-9",
  "00.000.000-0",
])
  assert.equal(parse({ rut }).success, false, rut);
let kBody = 1000000;
while (validators.rutCheckDigit(String(kBody)) !== "K") kBody++;
const kRut = `${String(kBody).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-k`;
assert.equal(parse({ rut: kRut }).data.rut.endsWith("-K"), true);
for (const email of [
  "",
  "sin-arroba",
  "persona@",
  "a b@example.cl",
  "a@@example.cl",
])
  assert.equal(parse({ email }).success, false, email);
for (const telefono of [
  "123",
  "123456789",
  "+1 555 123 4567",
  "9abcd1234",
  "+569123456789",
])
  assert.equal(parse({ telefono }).success, false, telefono);
for (const telefono of [
  "",
  "912345678",
  "56912345678",
  "+56 (9) 1234-5678",
  "221234567",
])
  assert.equal(parse({ telefono }).success, true, telefono);
for (const password of [
  "",
  "Aa1!",
  "abcdefgh1!",
  "ABCDEFGH1!",
  "Abcdefgh!",
  "Abcdefgh1",
  `Aa1!${"a".repeat(69)}`,
  `Aa1!${"ñ".repeat(35)}`,
])
  assert.equal(parse({ password }).success, false);
assert.equal(parse({ password: `Aa1!${"a".repeat(68)}` }).success, true);
assert.equal(
  schemas.userProfileSchema.safeParse({ ...profile, password: "" }).success,
  true,
  "Editing can retain the current password.",
);
let hashes = 0;
let admin = true;
const users = [];
const eventos = [];
const apiDeps = {
  "@/lib/auditoria/eventos": load("../src/lib/auditoria/eventos.ts", {
    "server-only": {},
    "@/lib/types/auditoria": load("../src/lib/types/auditoria.ts"),
  }),
  bcrypt: {
    default: {
      hash: async () => {
        hashes++;
        return "hash-simulado";
      },
    },
  },
  "@/lib/db/prisma-privada": {
    prismaPrivada: {
      $transaction: async (operacion) =>
        operacion(apiDeps["@/lib/db/prisma-privada"].prismaPrivada),
      eventoAuditoria: {
        create: async ({ data }) => ({ id: eventos.push(data) }),
      },
      rol: { findUnique: async () => ({ id: 2, nombre: "Bodega" }) },
      sucursal: {
        findUnique: async ({ where }) => (where.id === 1 ? { id: 1 } : null),
      },
      usuario: {
        create: async ({ data }) => {
          const user = {
            id: 10,
            ...data,
            rol: { nombre: "Bodega" },
            creadoEn: new Date(),
            actualizadoEn: new Date(),
          };
          users.push(user);
          return user;
        },
        findUnique: async () => structuredClone(users[0]),
        update: async ({ data }) => {
          for (const [campo, valor] of Object.entries(data))
            if (valor !== undefined) users[0][campo] = valor;
          return users[0];
        },
      },
    },
  },
  "@/lib/private/admin": {
    pharmacyAdmin: async () => (admin ? { id: 1, rolId: 1 } : null),
    noAdmin: () => Response.json({ error: "Acceso denegado" }, { status: 403 }),
  },
  "@/lib/private/users": {
    userSelect: {},
    serializeUser: (user) => {
      const safe = { ...user };
      delete safe.password;
      return safe;
    },
  },
  "@/lib/types/usuarios-y-roles": schemas,
};
const api = load("../src/app/api/[farmacia]/admin/usuarios/route.ts", {
  ...apiDeps,
  "@/lib/auth/confirm-deletion": {},
  "@/lib/auth/identity": identity,
  "@/lib/auth/pharmacy-route": {
    pharmacyRoute: (handler) => (request) =>
      handler(
        request,
        "privada",
        apiDeps["@/lib/db/prisma-privada"].prismaPrivada,
      ),
  },
});
const request = (method, data) =>
  new Request("http://localhost:3000/api/privada/admin/usuarios", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
for (const changes of [
  { rut: "12.345.678-9" },
  { email: "mal" },
  { telefono: "123" },
  { password: "debil" },
  { password: "" },
  { sucursalId: null },
  { sucursalId: 99 },
])
  assert.equal(
    (await api.POST(request("POST", { ...profile, ...changes }))).status,
    400,
  );
assert.equal(users.length, 0);
assert.equal(hashes, 0);
const created = await api.POST(request("POST", profile));
assert.equal(created.status, 201);
const data = await created.json();
assert.equal(data.telefono, "+56912345678");
assert.equal(data.email, "valido@example.cl");
assert.equal("password" in data, false);
assert.equal(eventos[0].actorId, 1);
assert.equal(eventos[0].entidadId, "10");
assert.equal("email" in eventos[0].datos, false);
assert.equal(hashes, 1);
assert.equal(
  (await api.PATCH(request("PATCH", { id: 10, telefono: "mal" }))).status,
  400,
);
assert.equal(
  (
    await api.PATCH(
      request("PATCH", { id: 10, telefono: "221234567", password: "" }),
    )
  ).status,
  200,
);
assert.equal(hashes, 1);
assert.equal(users[0].telefono, "+56221234567");
users[0].sucursalId = null;
assert.equal(
  (await api.PATCH(request("PATCH", { id: 10, activo: false }))).status,
  200,
);
assert.equal(
  (await api.PATCH(request("PATCH", { id: 10, activo: true }))).status,
  400,
);
assert.equal(
  (await api.PATCH(request("PATCH", { id: 10, activo: true, sucursalId: 1 })))
    .status,
  200,
);
admin = false;
assert.equal((await api.POST(request("POST", profile))).status, 403);
let ownSession = {
  id: 10,
  rol: { nombre: "Cajero", permisos: ["inicio", "pos", "caja", "ventas"] },
};
let ownWrites = 0;
const ownApiDeps = {
  bcrypt: {
    default: {
      hash: async () => {
        hashes++;
        return "hash-propio";
      },
    },
  },
  "@/lib/auth/session": { getPharmacyUser: async () => ownSession },
  "@/lib/private/permissions": load("../src/lib/private/permissions.ts"),
  "@/lib/db/prisma-privada": {
    prismaPrivada: {
      usuario: {
        update: async ({ where, data }) => {
          assert.equal(
            where.id,
            10,
            "Only the authenticated account may be updated.",
          );
          ownWrites++;
          Object.assign(users[0], data);
          return users[0];
        },
      },
    },
  },
  "@/lib/private/users": {
    userSelect: {},
    serializeUser: (user) => {
      const safe = { ...user };
      delete safe.password;
      return safe;
    },
  },
  "@/lib/types/usuarios-y-roles": schemas,
};
const ownApi = load("../src/app/api/[farmacia]/perfil/route.ts", {
  ...ownApiDeps,
  "@/lib/auth/identity": identity,
  "@/lib/auth/pharmacy-route": {
    pharmacyRoute: (handler) => (request) =>
      handler(
        request,
        "privada",
        ownApiDeps["@/lib/db/prisma-privada"].prismaPrivada,
      ),
  },
});
const sessionPermissions = await ownApi.GET(request("GET"));
assert.equal(
  sessionPermissions.headers.get("Cache-Control"),
  "private, no-store",
);
assert.deepEqual(await sessionPermissions.json(), [
  "inicio",
  "pos",
  "caja",
  "ventas",
]);
ownSession.rol = { nombre: "Bodega", permisos: ["inicio", "inventario"] };
assert.deepEqual(await (await ownApi.GET(request("GET"))).json(), [
  "inicio",
  "inventario",
]);
for (const change of [
  { id: 99, nombre: "Ajeno" },
  { rolId: 1 },
  { rol: { nombre: "Administrador" } },
  { activo: false },
]) {
  assert.equal((await ownApi.PATCH(request("PATCH", change))).status, 400);
}
assert.equal(ownWrites, 0);
assert.equal(
  (
    await ownApi.PATCH(
      request("PATCH", {
        nombre: "Mi perfil",
        telefono: "912345678",
        password: "",
      }),
    )
  ).status,
  200,
);
assert.equal(users[0].nombre, "Mi perfil");
assert.equal(users[0].rolId, 2);
assert.equal(users[0].activo, true);
assert.equal(hashes, 1, "An empty password preserves the current hash.");
assert.equal(
  (await ownApi.PATCH(request("PATCH", { password: "Nueva1!a" }))).status,
  200,
);
assert.equal(hashes, 2);
assert.equal(
  (await ownApi.PATCH(request("PATCH", { email: "invalido" }))).status,
  400,
);
ownSession = null;
assert.equal((await ownApi.GET(request("GET"))).status, 401);
assert.equal(
  (await ownApi.PATCH(request("PATCH", { nombre: "Sin sesión" }))).status,
  401,
);
console.log(
  "Usuarios: RUT y dígito verificador, correo, teléfono chileno, requisitos de contraseña, normalización y rechazo en API verificados.",
);
