import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  logging: {
    incomingRequests: {
      ignore: [
        /\/(?:pacientes|recetas|dispensacion|adjuntos|historial-y-reportes|reportes|libro-controlados|admin|farmacovigilancia|contingencia)(?:[/?]|$)/,
      ],
    },
  },
  async redirects() {
    const redirects = [
      {
        source: "/privada/:seccion(sucursales|ubicaciones)",
        destination: "/privada/sucursales-y-ubicaciones",
        permanent: true,
      },
      {
        source: "/privada/catalogo",
        destination: "/privada/productos-y-empaques",
        permanent: true,
      },
      {
        source: "/privada/productos/:path*",
        destination: "/privada/productos-y-empaques/:path*",
        permanent: true,
      },
      {
        source: "/privada/inventario",
        destination: "/privada/stocks-y-lotes",
        permanent: true,
      },
      {
        source: "/privada/stock-y-lotes/:path*",
        destination: "/privada/stocks-y-lotes/:path*",
        permanent: true,
      },
      {
        source: "/privada/ventas",
        destination: "/privada/historial-y-reportes",
        permanent: true,
      },
      {
        source: "/privada/indicadores",
        destination: "/privada/historial-y-reportes",
        permanent: true,
      },
      {
        source: "/privada/historial/:path*",
        destination: "/privada/historial-y-reportes/:path*",
        permanent: true,
      },
      {
        source: "/privada/reportes",
        destination: "/privada/historial-y-reportes",
        permanent: true,
      },
      {
        source: "/privada/caja",
        destination: "/privada/caja-del-dia",
        permanent: true,
      },
      {
        source: "/privada/usuarios-y-roles/:path*",
        destination: "/privada/usuarios/:path*",
        permanent: true,
      },
    ];
    const pharmacyRedirects = ["privada", "asistencial"].flatMap((farmacia) =>
      redirects.map(({ source, destination, permanent }) => ({
        source: source.replace("/privada", `/${farmacia}`),
        destination: destination.replace("/privada", `/${farmacia}`),
        permanent,
      })),
    );
    return [
      {
        source: "/privada/pos",
        destination: "/privada/punto-de-venta",
        permanent: true,
      },
      {
        source: "/asistencial/:acceso(pos|punto-de-venta)",
        destination: "/asistencial/dispensacion",
        permanent: true,
      },
      {
        source: "/privada/stocks-y-lotes/control-fefo",
        destination: "/privada/auditoria-fefo",
        permanent: true,
      },
      ...pharmacyRedirects,
    ];
  },
  turbopack: {
    rules: {
      "globals.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
