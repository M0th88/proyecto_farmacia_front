"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import styles from "@/components/admin-table.module.css";
import { TableSkeleton } from "@/components/data-table";
import { DeleteRecordDialog } from "@/components/delete-record-dialog";
import {
  type Action,
  InventarioActionDialog,
} from "@/components/inventario-action-dialog";
import { Button } from "@/components/ui/button";
import buttons from "@/components/ui/ui.module.css";
import { enviar } from "@/lib/client-api";
import type { Branch } from "@/lib/types/fefo-control";
import layout from "./configuracion-almacen.module.css";
import { descripcionAlmacen } from "./descripcion-almacen";

type Ubicacion = {
  id: number;
  nombre: string;
  tipo: string;
  sucursalId: number | null;
  equipoFrio: { nombre: string } | null;
};

type Configuracion = {
  sucursales: Branch[];
  ubicaciones: Ubicacion[];
  puedeConfigurar: boolean;
  puedeEliminar: boolean;
};

const encabezados = {
  sucursales: [
    "Sucursal",
    "Ubicaciones",
    "Alertas",
    "Excepciones FEFO",
    "Reingreso",
    "Acciones",
  ],
  ubicaciones: ["Ubicación", "Tipo", "Sucursal", "Equipo de frío", "Acciones"],
};

type Seccion = keyof typeof encabezados;

function Almacen({ children }: { children: ReactNode }) {
  return (
    <section className={styles.page}>
      <header>
        <h1 className={styles.title}>Sucursales y Ubicaciones</h1>
        <p className={styles.note}>{descripcionAlmacen}</p>
      </header>
      {children}
    </section>
  );
}

function AlmacenSection({
  id,
  action,
  children,
}: {
  id: Seccion;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={layout.section} id={id} aria-labelledby={`${id}-title`}>
      <header className={layout.sectionHeader}>
        <h2 id={`${id}-title`}>
          {id === "sucursales" ? "Sucursales" : "Ubicaciones"}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export function ConfiguracionAlmacenLoading() {
  return (
    <Almacen>
      <AlmacenSection id="sucursales">
        <TableSkeleton headers={encabezados.sucursales} />
      </AlmacenSection>
      <AlmacenSection id="ubicaciones">
        <TableSkeleton headers={encabezados.ubicaciones} />
      </AlmacenSection>
    </Almacen>
  );
}

function TablaAlmacen({
  seccion,
  children,
}: {
  seccion: Seccion;
  children: ReactNode;
}) {
  return (
    <div className={styles.card}>
      {children ? (
        <div className={styles.configurationTable}>
          <table aria-labelledby={`${seccion}-title`}>
            <thead>
              <tr>
                {encabezados[seccion].map((columna) => (
                  <th key={columna} scope="col">
                    {columna}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>{children}</tbody>
          </table>
        </div>
      ) : (
        <p role="status">No hay {seccion} registradas.</p>
      )}
    </div>
  );
}

function sucursalAction(sucursal?: Branch): Action {
  return {
    title: sucursal ? "Configurar sucursal" : "Nueva sucursal",
    body: {
      accion: "SUCURSAL",
      ...(sucursal && { id: sucursal.id }),
      nombre: sucursal?.nombre ?? "",
      alertasDias: sucursal?.alertasDias.join(", ") ?? "7, 30",
      permiteExcepcion: sucursal?.permiteExcepcion ?? false,
      permiteReingreso: sucursal?.permiteReingreso ?? false,
      procedimiento: sucursal?.procedimiento ?? "",
    },
    fields: [
      { key: "nombre", label: "Nombre real de la sucursal" },
      {
        key: "alertasDias",
        label: "Umbrales de alerta en días, separados por comas",
      },
      {
        key: "procedimiento",
        label: "Referencia de procedimiento validado por director técnico",
        optional: true,
      },
      {
        key: "permiteExcepcion",
        label: "El procedimiento permite excepciones FEFO",
        type: "checkbox",
      },
      {
        key: "permiteReingreso",
        label: "El procedimiento permite reincorporar devoluciones revisadas",
        type: "checkbox",
      },
    ],
  };
}

function ubicacionAction(
  sucursales: Branch[],
  {
    ubicacion,
    sucursalId,
  }: { ubicacion?: Ubicacion; sucursalId?: number } = {},
): Action {
  return {
    title: ubicacion
      ? `Asignar sucursal a ${ubicacion.nombre}`
      : "Nueva ubicación",
    body: {
      ...(ubicacion
        ? { accion: "UBICACION", ubicacionId: ubicacion.id }
        : { accion: "CREAR_UBICACION", nombre: "", tipo: "BODEGA" }),
      sucursalId: sucursalId ?? "",
    },
    fields: [
      ...(!ubicacion
        ? [
            { key: "nombre", label: "Nombre" },
            {
              key: "tipo",
              label: "Tipo",
              options: [
                { value: "BODEGA", label: "Bodega" },
                { value: "VITRINA", label: "Vitrina" },
              ],
            },
          ]
        : []),
      {
        key: "sucursalId",
        label: "Sucursal",
        type: "number",
        options: sucursales.map(({ id, nombre }) => ({
          value: id,
          label: nombre,
        })),
      },
    ],
  };
}

const destino = "/api/privada/fefo";

export function ConfiguracionAlmacen() {
  const client = useQueryClient();
  const [action, setAction] = useState<Action | null>(null);
  const [deleting, setDeleting] = useState<{
    id: number;
    nombre: string;
    tipo: "sucursal" | "ubicacion";
  } | null>(null);
  const query = useQuery<Configuracion>({
    queryKey: ["fefo-configuracion"],
    queryFn: async ({ signal }) => {
      const respuesta = await fetch(`${destino}?configuracion=1`, {
        signal,
        cache: "no-store",
      });
      if (!respuesta.ok)
        throw new Error("No se pudo cargar la configuración de Almacén.");
      return respuesta.json();
    },
  });
  const cambio = useMutation({
    mutationFn: async (values: Record<string, unknown>) => {
      const body = { ...values };
      if (typeof body.alertasDias === "string")
        body.alertasDias = body.alertasDias
          .split(",")
          .map((valor) => (valor.trim() === "" ? null : Number(valor)));
      const respuesta = await fetch(destino, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!respuesta.ok) {
        const error = await respuesta.json().catch(() => null);
        throw new Error(error?.error ?? "No se pudo guardar el cambio.");
      }
    },
    onSuccess: async () => {
      await client.invalidateQueries();
      setAction(null);
      toast.success("Configuración guardada.");
    },
  });

  if (query.isPending) return <ConfiguracionAlmacenLoading />;
  if (query.isError)
    return (
      <Almacen>
        <p role="alert">{query.error.message}</p>
        <div>
          <Button onClick={() => void query.refetch()}>Reintentar</Button>
        </div>
      </Almacen>
    );

  const { sucursales, ubicaciones, puedeConfigurar, puedeEliminar } =
    query.data;
  const sucursalesPorId = new Map(
    sucursales.map((item) => [item.id, item.nombre]),
  );
  const cantidadPorSucursal = new Map<number, number>();
  for (const { sucursalId } of ubicaciones)
    if (sucursalId !== null)
      cantidadPorSucursal.set(
        sucursalId,
        (cantidadPorSucursal.get(sucursalId) ?? 0) + 1,
      );

  function abrir(nuevaAccion: Action) {
    cambio.reset();
    setAction(nuevaAccion);
  }

  return (
    <Almacen>
      <AlmacenSection
        id="sucursales"
        action={
          puedeEliminar && (
            <Button onClick={() => abrir(sucursalAction())}>
              Nueva sucursal
            </Button>
          )
        }
      >
        <TablaAlmacen seccion="sucursales">
          {sucursales.length > 0
            ? sucursales.map((sucursal) => (
                <tr key={sucursal.id}>
                  <td>
                    <strong>{sucursal.nombre}</strong>
                  </td>
                  <td>{cantidadPorSucursal.get(sucursal.id) ?? 0}</td>
                  <td>{sucursal.alertasDias.join(", ")} días</td>
                  <td>
                    {sucursal.permiteExcepcion
                      ? "Con permiso y motivo"
                      : "Deshabilitadas"}
                  </td>
                  <td>
                    {sucursal.permiteReingreso
                      ? "Tras revisión"
                      : "Deshabilitado"}
                  </td>
                  <td>
                    <div className={styles.inline}>
                      {puedeConfigurar && (
                        <Button
                          variant="outline"
                          onClick={() => abrir(sucursalAction(sucursal))}
                        >
                          Configurar
                        </Button>
                      )}
                      {puedeConfigurar && (
                        <Button
                          variant="outline"
                          aria-label={`Añadir ubicación a ${sucursal.nombre}`}
                          onClick={() =>
                            abrir(
                              ubicacionAction(sucursales, {
                                sucursalId: sucursal.id,
                              }),
                            )
                          }
                        >
                          Añadir ubicación
                        </Button>
                      )}
                      {puedeEliminar && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            setDeleting({
                              id: sucursal.id,
                              nombre: sucursal.nombre,
                              tipo: "sucursal",
                            })
                          }
                          aria-label={`Eliminar sucursal ${sucursal.nombre}`}
                        >
                          Eliminar
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            : null}
        </TablaAlmacen>
      </AlmacenSection>
      <AlmacenSection
        id="ubicaciones"
        action={
          <div className={layout.sectionActions}>
            <Link
              href="/privada/cadena-de-frio"
              className={`${buttons.button} ${buttons.outline}`}
            >
              Configurar cadena de frío
            </Link>
            {puedeConfigurar && (
              <Button
                disabled={!sucursales.length}
                onClick={() => abrir(ubicacionAction(sucursales))}
              >
                Nueva ubicación
              </Button>
            )}
          </div>
        }
      >
        {puedeConfigurar && !sucursales.length && (
          <p className={styles.note}>
            Crea una sucursal para poder crear o asignar ubicaciones.
          </p>
        )}
        <TablaAlmacen seccion="ubicaciones">
          {ubicaciones.length > 0
            ? ubicaciones.map((ubicacion) => (
                <tr key={ubicacion.id}>
                  <td>
                    <strong>{ubicacion.nombre}</strong>
                  </td>
                  <td>
                    {ubicacion.tipo === "BODEGA"
                      ? "Bodega"
                      : ubicacion.tipo === "VITRINA"
                        ? "Vitrina"
                        : ubicacion.tipo}
                  </td>
                  <td>
                    {ubicacion.sucursalId
                      ? sucursalesPorId.get(ubicacion.sucursalId)
                      : "Sin sucursal asignada"}
                  </td>
                  <td>{ubicacion.equipoFrio?.nombre ?? "—"}</td>
                  <td>
                    <div className={styles.inline}>
                      {puedeConfigurar && !ubicacion.sucursalId && (
                        <Button
                          variant="outline"
                          disabled={!sucursales.length}
                          onClick={() =>
                            abrir(ubicacionAction(sucursales, { ubicacion }))
                          }
                        >
                          Asignar
                        </Button>
                      )}
                      {puedeEliminar && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            setDeleting({
                              id: ubicacion.id,
                              nombre: ubicacion.nombre,
                              tipo: "ubicacion",
                            })
                          }
                          aria-label={`Eliminar ubicación ${ubicacion.nombre}`}
                        >
                          Eliminar
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            : null}
        </TablaAlmacen>
      </AlmacenSection>
      {deleting && (
        <DeleteRecordDialog
          title={
            deleting.tipo === "sucursal"
              ? "Eliminar sucursal"
              : "Eliminar ubicación"
          }
          description={`¿Estás seguro de eliminar ${deleting.nombre}? Esta acción es permanente.`}
          onClose={() => setDeleting(null)}
          onDelete={async (password) => {
            await enviar(destino, "DELETE", {
              id: deleting.id,
              tipo: deleting.tipo,
              password,
            });
            await client.invalidateQueries();
          }}
        />
      )}
      {action && (
        <InventarioActionDialog
          action={action}
          onChange={setAction}
          onSubmit={(body) => cambio.mutate(body)}
          pending={cambio.isPending}
          error={cambio.error?.message}
          description={
            action.body.accion === "SUCURSAL"
              ? "Configura las alertas y los permisos de operación de esta sucursal."
              : "Selecciona la sucursal a la que pertenece físicamente la ubicación."
          }
        />
      )}
    </Almacen>
  );
}
