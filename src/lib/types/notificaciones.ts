export type Notificacion = {
  ruta: string;
  titulo: string;
  descripcion: string;
  detalle?: string;
  cantidad: number;
  prioridad: "alta" | "normal";
};
