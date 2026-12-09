export const stockDate = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

// PostgreSQL DATE se representa en Prisma a medianoche UTC, sin hora de rótulo.
export const fechaVencimientoAsistencial = (fecha: Date) =>
  fecha.toISOString().slice(0, 10);

export const diaDb = (dia: string) => new Date(`${dia}T00:00:00Z`);

// El día del rótulo está incluido. El cambio de día se determina en Chile.
export const vencioEnAsistencial = (fecha: Date, hoy = stockDate(new Date())) =>
  fechaVencimientoAsistencial(fecha) < hoy;

export const diasParaVencerEnAsistencial = (fecha: Date, hoy: string) =>
  (fecha.getTime() - diaDb(hoy).getTime()) / 86400000;

// La tabla compartida recibe días de Asistencial e instantes de Privada.
export const fechaFilaStock = (valor: string) =>
  valor.length === 10 ? valor : stockDate(new Date(valor));

// Count calendar dates in Chile rather than rounding partial 24-hour periods.
export function stockDaysRemaining(expires: Date, now: Date = new Date()) {
  return Math.round(
    (Date.parse(`${stockDate(expires)}T00:00:00Z`) -
      Date.parse(`${stockDate(now)}T00:00:00Z`)) /
      86400000,
  );
}

// Preserve the full expiry day in Chile, including daylight-saving offsets.
export function stockExpiry(date: string) {
  const offset =
    new Intl.DateTimeFormat("en", {
      timeZone: "America/Santiago",
      timeZoneName: "longOffset",
    })
      .formatToParts(new Date(`${date}T12:00:00Z`))
      .find((part) => part.type === "timeZoneName")
      ?.value.replace("GMT", "") || "+00:00";
  return new Date(`${date}T23:59:59.999${offset}`);
}
