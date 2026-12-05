import type { Branch } from "./fefo-control";

export type SucursalAlmacen = Branch & {
  activa: boolean;
  ubicacionGeograficaId: number | null;
};

export type UbicacionGeograficaAlmacen = {
  id: number;
  nombre: string;
  activa: boolean;
  sucursalIds: number[];
};

export type UbicacionInventarioAlmacen = {
  id: number;
  nombre: string;
  tipo: string;
  sucursalId: number | null;
  activa: boolean;
  equipoFrio: { nombre: string } | null;
};

export type ConfiguracionAlmacenDatos = {
  sucursales: SucursalAlmacen[];
  ubicaciones: UbicacionInventarioAlmacen[];
  geograficas: UbicacionGeograficaAlmacen[];
  puedeConfigurar: boolean;
  puedeEliminar: boolean;
};
