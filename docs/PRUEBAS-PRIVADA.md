# Farmacia Privada: devoluciones y validación de flujos

## Alcance

El sistema emite comprobantes internos. No se implementará integración con el SII.
Los tipos históricos `BOLETA` y `FACTURA` se conservan en la base para compatibilidad,
pero no representan emisión tributaria.

La nueva sección es `/privada/devoluciones-de-clientes`. Se accede desde el menú o
desde el comprobante de venta. La API es `/api/privada/devoluciones-clientes`.

## Devoluciones de clientes

- Permiso operativo `devoluciones`; consulta con `ventas` o `devoluciones`.
- Cada operación registra venta, operador, fecha, motivo, referencia, medio,
  importe y cantidades por producto/lote.
- La devolución puede ser parcial o total. Se aplica el descuento original y se
  conserva el importe exacto al devolver las unidades en varias operaciones.
- La clave de operación protege los reintentos. No debe cambiarse cuando se
  reintenta un envío sin respuesta; reutilizarla con otros datos se rechaza.
- Las unidades van a revisión de inventario. No aumentan el stock disponible,
  no restauran saldos de recetas y no alteran el libro de controlados al recibirlas.
- La revisión posterior requiere los permisos y procedimiento de reincorporación
  de la sucursal. Se conserva la trazabilidad original.
- Un reembolso en efectivo requiere permiso de caja, turno abierto y fondos
  suficientes; genera un egreso vinculado a la devolución.
- Las reversas de tarjeta o transferencia se realizan fuera del sistema y luego
  se registra su referencia. El sistema no ejecuta pagos bancarios.
- Las ventas anuladas no admiten nuevos reembolsos. Las ventas con devolución
  comercial no admiten una segunda reversa mediante anulación.
- Las devoluciones físicas antiguas descuentan cantidades disponibles, aunque no
  tengan un reembolso comercial registrado.
- Hay exportación PDF y Excel de devoluciones en Historial y Reportes.

## Base de datos

La migración `202612050002_devoluciones_clientes` solo agrega las tablas de
cabecera y detalle de devoluciones y sus restricciones. No borra tablas existentes.
Actualizar otras instalaciones con:

```powershell
npm run prisma:deploy:privada
npm run prisma:generate:privada
```

## Verificaciones

```powershell
npm run format:check
npm run check
npm run test:privada
npm run test:privada:integral
```

`test:privada` ejecuta pruebas aisladas de validaciones, permisos, productos,
stock, recetas, controlados, abastecimiento, caja, panel y cálculo de reembolsos.

`test:privada:integral` agrega dos recorridos HTTP contra el servidor ya existente
en `http://localhost:3000`. Requiere PostgreSQL accesible y las migraciones aplicadas.
No inicia servidores alternativos ni modifica Farmacia Asistencial.

### Escenarios integrales

1. Orden en borrador, envío y recepción parcial con unidades rechazadas.
2. Reintento de recepción sin duplicar stock y cierre de la recepción.
3. Devolución de rechazos a proveedor y cierre con referencia.
4. Preparación FEFO, confirmación física, venta y reintento idempotente.
5. Lotes múltiples, vencimiento, excepciones, último stock concurrente y separación por sucursal.
6. Recetas con saldos parciales, permisos y dispensaciones concurrentes.
7. Devolución con descuento, límite de cantidades y reembolso parcial/total.
8. Reintentos, claves reutilizadas con otros datos y devoluciones simultáneas.
9. Rechazo de operaciones sin sesión, sin permiso o fuera de la sucursal.
10. Devolución sin reingreso automático ni restauración del saldo de recetas.
11. Bloqueo de reembolso de ventas anuladas y bloqueo de doble reversa.
12. Caja abierta/cerrada, fondos insuficientes, egresos y cierre sin diferencia.
13. Exportaciones PDF/XLSX y renderizado real de páginas de compra, venta, caja e historial.
14. Cierre concurrente con reembolso: el arqueo conserva todos los egresos confirmados.
15. Reporte de ventas sin anulaciones, con reembolsos y neto cobrado al cierre del período.

Los recorridos crean datos con un identificador único y eliminan sus propios
fixtures al terminar. El recorrido integral guarda sus identificadores en un
manifiesto temporal para permitir limpieza si la conexión se interrumpe. Nunca
se deben borrar registros ajenos para dejar una prueba en verde.
