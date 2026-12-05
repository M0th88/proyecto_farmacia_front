# Farmacia Privada: alcance actual

## Flujos disponibles

- Usuarios, roles y permisos por operación, con separación por sucursal.
- Catálogo de productos, presentaciones, precios y condiciones de venta.
- POS con preparación FEFO, confirmación física de lotes, descuentos, convenios y medios de pago.
- Revisión de recetas, saldo por presentación y vinculación con las unidades vendidas.
- Libro de controlados por sucursal, firma, conciliación y exportación en modalidad de simulación.
- Compras, recepciones parciales y totales, productos rechazados y devoluciones a proveedores.
- Inventario, cuarentenas, segregación, vencimientos, retiros de mercado y cadena de frío.
- Apertura, movimientos y cierre de caja con arqueo.
- Devoluciones parciales y totales de clientes, con reembolso y recepción pendiente de revisión.
- Historial, comprobantes internos y reportes PDF/Excel, incluidos reembolsos y neto cobrado.

## Comprobantes internos: sin integración tributaria

Por decisión del proyecto, no se usará integración con el SII. No constituye una
funcionalidad pendiente. Los comprobantes se pueden imprimir o guardar como PDF,
pero no tienen validez tributaria. Se conservan los tipos históricos `BOLETA` y
`FACTURA` en la base para compatibilidad; su uso no significa emisión electrónica.

Las operaciones con tarjetas o transferencias se realizan fuera del sistema. La
aplicación registra el medio de pago y, en las devoluciones, la referencia de la reversa.

## Devoluciones de clientes

La sección `/privada/devoluciones-de-clientes` está en el menú y también se abre
desde el comprobante de venta. Calcula el reembolso con el descuento de la venta,
controla cantidades e idempotencia y conserva los datos del operador.

El reembolso en efectivo exige permiso de caja, un turno abierto y fondos
suficientes. Los productos recibidos quedan en revisión, fuera del stock vendible.
Su evaluación posterior usa el procedimiento y los permisos de Auditoría FEFO.
No se restauran automáticamente saldos de recetas ni se realizan asientos de
controlados hasta que exista el movimiento de inventario correspondiente.

## Validación

Las instrucciones y escenarios están en [Pruebas de Privada](docs/PRUEBAS-PRIVADA.md).

```powershell
npm run check
npm run test:privada
npm run test:privada:integral
```

Las pruebas HTTP utilizan el servidor existente en `http://localhost:3000` y
fixtures propios. La aplicación mantiene su alcance de simulación: completar los
recorridos de prueba no convierte los comprobantes ni el libro de controlados en
documentos oficiales.
