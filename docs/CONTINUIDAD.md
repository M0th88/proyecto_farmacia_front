# Respaldo, restauración y contingencia

## Metas de la simulación

| Medida | Meta inicial | Cómo se comprueba |
| --- | --- | --- |
| RPO | Hasta 1 hora desde el último respaldo válido | El verificador revisa la antigüedad y el SHA-256 por farmacia. |
| RTO | Hasta 2 horas para volver a operar | Medir desde la declaración de la caída hasta restaurar, verificar ambas bases y reabrir el flujo operativo. |

La tarea guarda un archivo PostgreSQL en formato personalizado y un manifiesto por farmacia. El archivo incluye esquema, migraciones, bitácora y los bytes de los adjuntos. Un rol de base de datos separado puede generar la copia con permisos de lectura. Los roles de clúster y las credenciales se reconstruyen desde la configuración del despliegue.

## Programar los respaldos

1. Coloca el proyecto en `/opt/farmacia` o ajusta las rutas de la unidad. El servicio usa Node, `pg_dump` y `pg_restore` compatibles con PostgreSQL, además de AWS CLI para S3 y SNS. En un entorno de pruebas con Docker se puede indicar `BACKUP_PG_TOOL_CONTAINER` para ejecutar las herramientas `pg_*` en el contenedor elegido.
2. Usa una cuenta de servicio dedicada y guarda su configuración en `/etc/farmacia/respaldo.env` con permisos restringidos. Configura `DATABASE_URL_PRIVADA` y `DATABASE_URL_ASISTENCIAL` para el origen, `BACKUP_S3_URI` para el bucket privado cifrado y `BACKUP_ALERT_SNS_ARN` para el canal de fallos. La identidad AWS necesita permisos para escribir en los prefijos de Farmacia y publicar en el tema SNS.
3. Copia las unidades de `ops/systemd` a `/etc/systemd/system`. Ejecuta `systemctl daemon-reload`, `systemctl start farmacia-respaldo@respaldar.service` y después `systemctl enable --now farmacia-respaldo.timer farmacia-respaldo-verificar.timer`. El respaldo guarda primero una copia local y publica el manifiesto en S3 después de subir el archivo. Configura la retención en el destino y controla el espacio de la carpeta de trabajo.
4. Comprueba ambos respaldos y envía una alerta de prueba en el entorno de ensayo. El servicio devuelve un código de error si falla un respaldo, su subida o el chequeo de antigüedad e integridad. Los temporizadores corren cada 30 minutos y el control se ejecuta cuatro veces por hora.

Para probar desde la consola usa `npm run db:respaldo` y `npm run db:respaldo:verificar`. `BACKUP_DIR` permite elegir dónde guardar las copias. `.backups` queda excluida de Git.

## Recuperar

1. Pausa el registro en línea y aplica el procedimiento de contingencia. Anota el inicio del incidente y qué sucursales están afectadas.
2. Descarga el `.dump` y su manifiesto `.dump.json`. Usa `pg_restore --list archivo.dump` para consultar la versión de origen y prepara un PostgreSQL aislado con el mismo parche o uno posterior compatible. La restauración de las copias de AWS se verificó con PostgreSQL 16.16. PostgreSQL 16.15 rechazó el parámetro `pg_attver` de esas copias. Crea una base vacía con nombre `farmacia_privada_restauracion_ensayo` o `farmacia_asistencial_restauracion_ensayo` y configura `RESTORE_DATABASE_URL`.
3. Ejecuta `node scripts/continuidad-postgres.mjs restaurar privada ruta/al/archivo.dump` o el equivalente para Asistencial. La herramienta comprueba el nombre del destino y el checksum. Aplica toda la restauración en una transacción. Reconfigura los roles del destino antes de conectarlo a la aplicación.
4. Compara datos, inventario por bodega y lote, saldos, usuarios, operaciones y adjuntos. Revisa `_prisma_migrations` contra la versión de código del respaldo antes de aplicar migraciones posteriores. Si hay una migración aplicada que falta en la rama, recupera primero su archivo original del historial correspondiente. Verifica las relaciones, la bitácora y una venta o entrega con datos ficticios antes de cambiar la conexión del servicio.
5. Conserva ambos tiempos del incidente y concilia la planilla antes de cerrar el registro de contingencia. Si hubo una falla de respaldo, documenta el rango real de transacciones no recuperadas.

`npm run test:restauracion` crea un PostgreSQL Docker aislado con puerto local dinámico. Prueba despliegues desde cero y actualizaciones con datos previos. En Privada incluye el catálogo con `codigoCatalogo`, el convenio histórico y una venta con clave originada cuando Documentos POS precedía a FEFO. Verifica la restauración de stock, operaciones, casos, adjuntos y la protección de la bitácora.

## Registrar durante una caída y conciliar

Descarga por adelantado la plantilla en **Reportes Generales → Contingencia** de cada farmacia. Usa un folio único por sucursal o establecimiento y una fila por medicamento, ubicación y lote. En papel conserva la misma información y transcríbela a un CSV UTF-8 delimitado por `;`. Las fechas requieren desfase horario, como `2026-12-05T10:30:00-03:00`. Usa los identificadores del inventario y el número físico de lote. Completa los datos clínicos y administrativos mínimos en un soporte protegido.

- En **Privada**, registra pago y total. Usa comas para separar números de recetas en la columna `recetas`. El circuito automático genera una boleta interna simulada y verifica el precio, pago, receta, FEFO y clasificación con las reglas del POS. Las facturas y las diferencias de precios o de caja requieren revisión por el responsable antes de conciliar.
- En **Asistencial**, incluye paciente, programa y receta. Escribe el RUT con puntos y guion. La entrega debe cuadrar con los lotes físicos anotados y la cuota mensual. Un mes cerrado se revisa con el historial y el referente antes de hacer ajustes.
- Si el sistema pudo guardar la operación antes de fallar, localiza su número y colócalo en `operacion_existente`. Se verifica la coincidencia y se vincula sin descontar nuevamente. **Revisar planilla** muestra por folio qué puede pasar a validación. **Confirmar conciliación** ejecuta las validaciones y guarda el movimiento y el folio en una sola transacción. Los folios con diferencias quedan en el resultado para revisión y no se aplican. Vuelve a importar el mismo archivo para comprobar que las filas confirmadas aparecen como **Ya registrada**. Conserva el original hasta terminar la conciliación física.
