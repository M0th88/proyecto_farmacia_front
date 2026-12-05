import type { ReactNode } from "react";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { Skeleton } from "@/components/ui/skeleton";
import styles from "./cadena-de-frio.module.css";

const columnas = {
  equipos: [
    "Equipo y ubicación",
    "Rango",
    "Última lectura",
    "Estado",
    "Acción",
  ],
  lecturas: [
    "Fecha",
    "Equipo",
    "Origen",
    "Temperatura",
    "Rango aplicado",
    "Operador y comentarios",
  ],
} as const;

export function CabeceraFrio() {
  return (
    <header className="pos-header">
      <div>
        <h1>
          Cadena de frío
          <AyudaModulo modulo="cadena-de-frio" />
        </h1>
        <span>
          Registra temperaturas de la simulación y revisa las existencias en
          cuarentena.
        </span>
      </div>
    </header>
  );
}

export function TablaFrio({
  tipo,
  cargando = false,
  children,
}: {
  tipo: keyof typeof columnas;
  cargando?: boolean;
  children?: ReactNode;
}) {
  const encabezados = columnas[tipo];
  return (
    <div className={styles.tablaScroll}>
      <table className={styles.tabla}>
        <thead>
          <tr>
            {encabezados.map((encabezado) => (
              <th key={encabezado}>{encabezado}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cargando
            ? ["primera", "segunda"].map((fila) => (
                <tr key={fila}>
                  {encabezados.map((encabezado) => (
                    <td key={encabezado}>
                      <Skeleton style={{ width: "80%" }} />
                    </td>
                  ))}
                </tr>
              ))
            : children}
        </tbody>
      </table>
    </div>
  );
}
