# Guía de uso de Farmacia Privada

Esta guía describe cómo operar la farmacia privada del simulador, desde la creación de un producto hasta su venta y el cierre de caja. Usa datos ficticios para practicar. Los documentos tributarios y las notificaciones externas que aparecen en el sistema son simulados.

## Ingreso y navegación

1. En la pantalla inicial, selecciona **Farmacia Privada**. En el entorno local también puedes abrir `http://localhost:3000/login/privada`.
2. Ingresa con el correo o RUT y la contraseña de tu cuenta de Farmacia Privada.
3. Comprueba que la barra superior indique **Farmacia Privada**. El menú lateral agrupa las secciones por tarea. El botón **POS** abre el punto de venta y la campana muestra avisos operativos, como lotes vencidos o próximos a vencer, stock bajo y órdenes atrasadas.
4. Abre el menú de tu nombre para ver tu perfil, entrar a Configuración o cerrar sesión.

El **rol** define las pantallas y acciones disponibles. La **sucursal asignada** delimita el inventario y las operaciones que puede usar una cuenta de trabajo. Un administrador puede consultar varias sucursales y elegir en el POS la que entrega. Si el sistema indica que tu cuenta está sin sucursal, la asignación se hace en **Administrador → Usuarios**.

## Panel

Muestra el resumen de ventas, medios de pago, productos más vendidos, stock bajo y lotes que requieren atención. Selecciona un período para comparar la actividad y abre el acceso del indicador que quieras investigar. Si una tarjeta se refiere a un lote, consulta su cantidad y ubicación en **Stocks y Lotes** antes de actuar.

## Almacén

### Stocks y Lotes

Sirve para consultar las existencias por producto, lote y ubicación, y para registrar una entrada directa. Busca por nombre, código, lote, ubicación o estado. Usa las cabeceras para ordenar y las acciones de la fila para ver el detalle.

Para una entrada directa, pulsa **Añadir stock**, selecciona la presentación y la ubicación, e ingresa cantidad, número de lote, vencimiento, fecha y hora de recepción y los demás datos que correspondan. Copia el rótulo del envase y marca la verificación física cuando puedas comprobarlo. La guía de recepción es obligatoria para controlados. Si el rótulo solo trae mes y año o el lote no se puede verificar, registra esa situación para revisión en **Auditoría FEFO**.

Si la entrada corresponde a una orden, regístrala con **Compras → Recibir**. Esa recepción ya incorpora lo aceptado. El **stock físico** incluye las unidades que puedan estar bloqueadas. Para vender, el POS utiliza el saldo apto de la sucursal.

### Generador de etiquetas

Busca un producto y agrégalo a la lista. Selecciona su lote y ubicación, define las copias y la orientación, y revisa la vista previa antes de pulsar **Imprimir**. Si el producto carece de código de barras, **Generar y guardar código** le asigna un código interno que reconoce el POS. Es una operación de rotulación. Las entradas de inventario se registran en Stocks y Lotes o Compras.

### Otros Productos

Permite administrar artículos distintos de los medicamentos, como insumos o productos de cuidado personal. Crea o edita la ficha con su nombre, código, categoría y precio, según los campos disponibles. Consulta sus existencias o abre el acceso a etiquetas desde las acciones de la fila. Registra las unidades por lote y ubicación en **Stocks y Lotes**.

### Sucursales y Ubicaciones

- **Ubicación geográfica**. Representa una ciudad o zona y puede agrupar varias sucursales.
- **Sucursal**. Es un local de la farmacia. Allí se configuran los umbrales de alerta y, cuando corresponde, el procedimiento para excepciones FEFO y reingresos.
- **Ubicación de inventario**. Es un lugar físico dentro de una sucursal, como una bodega o una vitrina. Cada sucursal puede tener varias ubicaciones.

Crea o selecciona primero la ciudad y la sucursal. Después pulsa **Nueva ubicación** y asigna el nombre, el tipo y la sucursal. Usa **Desactivar** cuando corresponda dejar de usar un registro en nuevas operaciones. Si mueves unidades entre ubicaciones, registra un traspaso desde **Auditoría FEFO**.

### Cadena de frío

1. Usa **Registrar equipo** para asociar el refrigerador a su ubicación de inventario.
2. Usa **Configurar fármaco refrigerado** para registrar el rango de temperatura de la presentación y la referencia de conservación.
3. En cada recepción refrigerada, selecciona una ubicación con equipo compatible e ingresa la lectura solicitada. Una lectura ausente o fuera de rango deja las unidades afectadas en cuarentena.
4. Durante el almacenamiento, abre **Registrar lectura** en el equipo e ingresa la mínima, la máxima y la fecha y hora observadas. Puedes agregar **Comentarios Adicionales (Opcional)**.
5. Si se abre un incidente, revisa las unidades afectadas. Con los permisos correspondientes, puedes mantener la cuarentena, liberar tras la revisión y una lectura en rango, o confirmar la baja con motivo y respaldo.

### Cuarentena Sanitaria

Reúne las unidades apartadas por daño, sospecha de contaminación u otro problema de calidad. Revisa el lote, ubicación, cantidad y motivo. Puedes imprimir una etiqueta para identificar lo separado. Un usuario autorizado registra la liberación o el rechazo y su justificación. Los incidentes de temperatura se gestionan desde **Cadena de frío**.

### Cuarentena Transitoria

Reúne retenciones temporales mientras se aclaran dudas de rotulación, embalaje o recepción. Consulta el motivo, verifica la existencia física y registra la decisión con la autorización correspondiente. Las unidades quedan bloqueadas mientras el caso está abierto.

## Segregación de Productos

### Segregar Productos

Busca la existencia y verifica producto, lote y ubicación. Ingresa las unidades que vas a apartar, elige cuarentena sanitaria o transitoria e indica el motivo. Confirma el registro e identifica físicamente las unidades. Continúa el seguimiento en la cuarentena elegida.

### Productos Vencidos

Identifica los lotes vencidos y permite registrar el retiro físico de sus unidades. Verifica el lote, la fecha y la ubicación, imprime la etiqueta si corresponde y registra la cantidad que efectivamente retiras. Si corresponde devolver unidades al proveedor, **Devoluciones a Proveedor** permite emitir una devolución desde el saldo que sigue registrado. Coordina la salida física y su registro para descontar esas unidades una sola vez.

### Retiro de Mercado

Registra una alerta de retiro en el simulador. Selecciona el producto y el lote afectado, completa la referencia y el motivo y confirma. El lote indicado se bloquea para la venta. Revisa las existencias afectadas y registra su separación física según corresponda.

### Productos Rechazados

Muestra las unidades rechazadas durante una recepción, junto con el proveedor, el lote cuando se conoce y el motivo. Filtra los pendientes, selecciona los registros del mismo proveedor y pulsa **Devolver al proveedor** para emitir la devolución. Puedes consultar aquí los que ya se devolvieron.

### Devoluciones a Proveedor

Permite seguir las devoluciones y registrar su documentación. Usa **Devolver desde stock** para despachar unidades vencidas o retiradas que aún estén registradas en el inventario. Selecciona proveedor, existencias y cantidades. La emisión descuenta las unidades despachadas. Cuando llegue la nota de crédito, pulsa **Registrar nota** y guarda su número y monto para cerrar la devolución.

## Catálogo y proveedores

### Productos y Empaques

Mantiene las fichas que usan Compras, Almacén y el POS. Usa **Añadir productos** para crear una presentación. Completa su identificación, categoría, concentración, forma farmacéutica, condición de venta y precio, según el producto. Si la venta se realiza por unidad, usa una ficha que represente esa unidad con su propio precio y existencias. Guardar la ficha la deja en el catálogo. Las unidades se incorporan al recibirlas.

### Proveedores

Pulsa **Nuevo proveedor** y completa el RUT y **Nombre o Razón Social**. El **Nombre de fantasía** es el nombre comercial. En **Nombre de la persona de contacto** escribe quién atiende los pedidos. Completa el correo y la dirección si los tienes.

En **Celular**, escribe los ocho dígitos que siguen al prefijo fijo `+56 9`. Es obligatorio para un proveedor nuevo. **Teléfono fijo (opcional)** muestra `+56` y requiere el código de área junto con el número si lo completas. Guarda la ficha con **Proveedor activo** para poder seleccionarla en Compras.

### Compras

1. Pulsa **Nueva orden**. Selecciona un proveedor activo y agrega los productos del catálogo con cantidad y costo unitario. Puedes indicar una fecha esperada y observaciones.
2. Pulsa **Guardar borrador** si aún estás preparando el pedido. Usa **Enviar** en la orden cuando hayas coordinado el despacho con el proveedor, o **Crear y enviar** para dejarla directamente como enviada. Ambas acciones registran el estado dentro del simulador.
3. Cuando llegue el pedido, pulsa **Recibir**. Elige la **Ubicación de destino** e indica la guía cuando corresponda. En cada línea, registra las unidades aceptadas, el lote y el vencimiento. Si hay unidades rechazadas, ingresa la cantidad y su motivo.
4. Pulsa **Confirmar recepción**. Lo aceptado pasa al inventario según la verificación del lote y los controles aplicables. Lo rechazado pasa a **Productos Rechazados**. Si todavía falta parte del pedido, la orden queda **Recibida parcial** y puedes volver a usar **Recibir** para registrar el saldo.

### Convenios

Crea un convenio de descuento, indica su porcentaje y deja activo el que corresponda. Vincula al cliente por su RUT. En el POS, abre **Convenio del cliente**, busca ese RUT y comprueba el descuento antes de cobrar. La afiliación y el cálculo se gestionan con los datos del simulador.

### Marcas

Crea o edita una marca y asígnala al producto desde la sección de asignación. La marca describe el producto en el catálogo. El proveedor identifica a quien abastece cada compra.

## POS

El **Punto de Venta** está en la barra superior. Utiliza los lotes aptos de la sucursal que entrega.

1. Comprueba **Sucursal que entrega**. Busca por nombre o escanea el código del producto y agrega la cantidad al carrito.
2. Pulsa **Cobrar**. Si el producto exige receta, selecciona una receta revisada para el paciente o, si tienes permiso, registra la revisión del original en ese paso. Si el cliente usa convenio, búscalo por RUT y verifica el descuento.
3. Selecciona **Boleta** o **Factura**. Para factura, completa los datos de facturación. Elige el medio de pago. En efectivo, ingresa el monto recibido para calcular el vuelto. En los demás medios, confirma que recibiste el pago.
4. Pulsa **Preparar lotes**. FEFO propone primero los lotes aptos que vencen antes. Compara el lote y la cantidad propuestos con el envase que entregarás. Una excepción requiere autorización del perfil y del procedimiento de la sucursal, además de un motivo.
5. Pulsa **Confirmar entrega y registrar**. En ese momento se guarda la venta y se descuentan los lotes confirmados. Abre la vista previa para imprimirla o guardarla como PDF. Es un comprobante interno de la simulación.

## Administrador

### Usuarios

Permite crear y administrar cuentas de trabajo. Busca o crea al usuario y revisa su estado, rol y sucursal. Cuando corresponda, usa **Mostrar solo usuarios sin sucursal asignada** para encontrar cuentas pendientes. Edita la asignación desde la ficha de la cuenta.

### Roles

Define qué puede consultar y qué puede ejecutar cada grupo de usuarios. Crea o edita un rol y selecciona los permisos necesarios. Después asígnalo desde **Usuarios**. Operaciones como autorizar excepciones FEFO, revisar recetas, liberar inventario, anular ventas o firmar el libro se habilitan con permisos específicos.

## Reportes Generales

### Auditoría FEFO

Sirve para comprobar qué lote salió o debe salir primero y para resolver diferencias físicas. Filtra por sucursal y estado, compara la cantidad, el lote y el rótulo con el inventario físico y consulta la trazabilidad. Según tu permiso, puedes conciliar cantidades, revisar recepciones, bloquear, liberar o traspasar existencias.

Para una **anulación de venta**, busca su número en **Historial y Reportes**. En **Auditoría FEFO → Anulaciones y devoluciones → Anular venta**, ingresa el ID de la venta y el motivo. El cambio deja la venta anulada. El movimiento físico y el reembolso se gestionan por sus propios procedimientos.

Para una **devolución de cliente**, abre **Recibir devolución** e ingresa el ID del detalle que aparece en el historial, la ubicación receptora, la cantidad realmente recibida y el motivo. Queda pendiente de revisión. El reingreso al stock vendible requiere un lote apto, permiso de liberación y un procedimiento de sucursal que lo permita.

### Auditoría de accesos

Consulta los eventos registrados por la aplicación, como consultas protegidas, exportaciones y cambios de permisos. Filtra por **Acción**, **Entidad** y **Resultado**, y abre el evento para revisar el actor, la fecha y los datos registrados. Cuando un módulo muestra adjuntos protegidos, su acceso depende del permiso del usuario y del alcance del registro.

### Inventario Histórico

Explica los cambios de stock a lo largo del tiempo. Selecciona un período, filtra por tipo de movimiento y busca el producto o lote. Revisa la fecha, ubicación, cantidad, motivo y responsable. Para confirmar cuánto queda disponible hoy, vuelve a **Stocks y Lotes**.

### Historial y Reportes

Busca una venta por su número y abre el detalle para ver los productos, lotes, cantidades, cobro y comprobante. Conserva el número de venta o el ID de la línea si necesitas tramitar una anulación o una devolución desde **Auditoría FEFO**.

En **Exportar reportes**, selecciona el tipo, indica el período si se solicita y elige **Descargar Excel** o **Descargar PDF**. Según el rol, encontrarás ventas, productos vendidos, inventario por lote, stock por categoría, recetas recibidas y libro de controlados.

### Contingencia

Descarga la plantilla desde **Reportes Generales → Contingencia**. Durante una caída, registra un folio por venta y anota fecha y hora, producto, lote, ubicación, unidades, pago y total. Cuando vuelva el sistema, revisa si alguna venta alcanzó a guardarse e indica su número en `operacion_existente` para vincularla. Carga el CSV, pulsa **Revisar planilla** y confirma la conciliación de las filas que puedan procesarse. Los folios ya registrados no se vuelven a descontar. Las filas con diferencias quedan para revisión. [Guía de continuidad y conciliación](CONTINUIDAD.md)

### Farmacovigilancia

Abre **Registrar sospecha** para documentar una posible reacción adversa en la simulación. Agrega la referencia del paciente, el medicamento, lo observado y los datos solicitados. Puedes dejar pendiente el lote si todavía no se conoce y completarlo luego con **Editar ficha**. La persona autorizada asigna un referente, registra el seguimiento y completa la revisión.

Usa **Descargar ficha de simulación** si necesitas revisar el caso fuera de la pantalla. Para marcarlo como notificado, registra un folio simulado `SIM-…` o selecciona evidencia adjunta del caso. Luego puedes registrar el motivo de cierre.

### Caja del Día

Muestra el resumen de ventas del día y la distribución por medio de pago. Para controlar tu efectivo, pulsa **Abrir turno** y registra el fondo inicial. Durante el turno, registra ingresos y egresos de caja con su motivo. Las ventas en efectivo del turno se incluyen en el arqueo.

Al cerrar, cuenta el efectivo, registra el monto contado y revisa el sobrante o faltante. La tarjeta o transferencia se contabiliza como medio de pago en el resumen. El arqueo corresponde al efectivo físico.

### Recetas

Consulta recetas revisadas y rechazos. Busca por número, RUT, nombre, folio o referencia. Revisa qué presentación se prescribió, cuánto se ha entregado, el saldo y las ventas asociadas. Para incorporar la receta a una venta, usa el selector del **POS**. Allí la persona con permiso puede transcribir las líneas, registrar la referencia del original y confirmar la revisión o el rechazo.

### Libro de Controlados

Consulta el saldo y los movimientos por presentación y sucursal. La condición de venta determina la receta que pide el POS. La clasificación documentada determina si la presentación se registra en el libro.

Con el permiso correspondiente, abre **Clasificación legal del catálogo**, guarda la clasificación con su referencia, selecciona la sucursal y usa **Abrir libro** para ingresar el conteo inicial. Después revisa los movimientos originados por las operaciones, registra correcciones o bajas justificadas cuando corresponda y firma los registros con tu contraseña. **Vista previa SCEP simulado** permite consultar y descargar el Excel del período para el ejercicio.

## Menú de la cuenta

- **Ver mi perfil** muestra nombre, RUT, correo, rol, farmacia y sucursal. Desde ahí puedes actualizar tu foto o entrar a **Editar datos de la cuenta**.
- **Configuración** permite guardar los datos personales que tu cuenta tenga habilitados para editar.
- **Cambiar de farmacia** aparece para la cuenta autorizada para operar en ambas farmacias.
- **Cerrar sesión** termina el acceso de esa sesión.

## Ejercicio de principio a fin

1. En la simulación, usa una sucursal activa con una bodega o vitrina. En **Productos y Empaques**, crea una presentación de prueba de **Venta directa**, con un precio de `$2.000` y un código que puedas buscar.
2. Crea un proveedor activo de prueba. En **Compras**, pide **10 unidades** de esa presentación y registra la orden como enviada.
3. Pulsa **Recibir**, selecciona una ubicación de la sucursal y registra las **10 aceptadas**, un lote de prueba y su fecha de vencimiento futura. Confirma y busca el lote en **Stocks y Lotes**. Comprueba que se muestren las **10 unidades**.
4. Abre un turno en **Caja del Día** con un fondo inicial de `$10.000`. En el **POS** de la misma sucursal, agrega **2 unidades** del producto y cobra `$4.000` en efectivo, sin descuento. Verifica el lote sugerido antes de confirmar.
5. Abre la venta en **Historial y Reportes** y comprueba que el detalle muestre las **2 unidades** y el lote entregado. En **Stocks y Lotes** deben quedar **8 unidades**. Si esa fue la única venta en efectivo del turno y no hubo movimientos de caja, el efectivo esperado es **$14.000**.

Si el producto no aparece en el POS o no puedes agregarlo, revisa el precio de la ficha, la sucursal, el saldo disponible y el estado del lote. Si el bloqueo aparece al cobrar, revisa los datos del pago y la receta cuando corresponda. Si la pantalla no confirmó el resultado, busca la operación en el historial antes de registrarla otra vez.
