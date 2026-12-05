import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("../", import.meta.url));
const pruebas = [
  "test-user-validation.mjs",
  "test-roles.mjs",
  "test-products.mjs",
  "test-stock.mjs",
  "test-recetas.mjs",
  "test-controlados.mjs",
  "test-abastecimiento.mjs",
  "test-panel.mjs",
  "test-devoluciones-clientes.mjs",
  ...(process.argv.includes("--integral")
    ? ["test-fefo-integration.mjs", "test-privada-integral.mjs"]
    : []),
];
let fallas = 0;
for (const prueba of pruebas) {
  console.log(`\nPrueba: ${prueba}`);
  const resultado = spawnSync(process.execPath, [`scripts/${prueba}`], {
    cwd: raiz,
    stdio: "inherit",
    timeout: 600000,
  });
  if (resultado.error) console.error(resultado.error.message);
  if (resultado.status !== 0) fallas++;
}
console.log(
  `\nResultado: ${pruebas.length - fallas}/${pruebas.length} pruebas aprobadas.`,
);
process.exitCode = fallas ? 1 : 0;
