import type { ModuloConAyuda } from "./titulos-ayuda";

type AyudaModulo = {
  titulo: string;
  descripcion: string;
  pasos: string[];
  detalles: { titulo: string; texto: string }[];
};

export const ayudaModulos = {
  "devoluciones-de-clientes": {
    titulo: "Devoluciones de clientes",
    descripcion:
      "Registra devoluciones parciales o totales vinculadas a una venta de Farmacia Privada y conserva el respaldo del reembolso.",
    pasos: [
      "Busca el número de venta o abre esta sección desde su comprobante en Historial y Reportes.",
      "Indica las unidades recibidas de cada producto y lote. No puedes superar las unidades vendidas menos las devoluciones anteriores.",
      "Selecciona una ubicación de la misma sucursal para la revisión física, indica el motivo y el medio de reembolso.",
      "Comprueba el importe calculado con el descuento de la venta, completa la referencia y confirma la recepción y el reembolso.",
      "Consulta el historial y continúa la evaluación de los productos en Auditoría FEFO.",
    ],
    detalles: [
      {
        titulo: "Stock y recetas",
        texto:
          "Los productos recibidos quedan pendientes de revisión, fuera del stock disponible. La devolución no restaura automáticamente el saldo de recetas ni altera el libro de controlados; los movimientos posteriores se registran durante la revisión autorizada.",
      },
      {
        titulo: "Reembolso y caja",
        texto:
          "En efectivo necesitas permiso de caja, un turno abierto y fondos suficientes: el sistema registra un egreso. Para tarjetas o transferencia, realiza la reversa fuera del sistema y registra la referencia correspondiente.",
      },
      {
        titulo: "Reintentos y anulaciones",
        texto:
          "Si falla la conexión, reintenta sin cambiar los datos para no duplicar el registro. No se reembolsa una venta anulada ni se anula una venta que ya tiene una devolución con reembolso.",
      },
      {
        titulo: "Comprobantes internos",
        texto:
          "Los comprobantes y referencias son internos. No se emiten documentos tributarios ni se realizan operaciones bancarias desde esta sección.",
      },
    ],
  },
  "cadena-de-frio": {
    titulo: "Cadena de frío",
    descripcion:
      "Registra las temperaturas de equipos y productos refrigerados en la simulación, revisa incidentes y controla las unidades en cuarentena.",
    pasos: [
      "Usa Registrar equipo para asociar un equipo a una ubicación de inventario e indicar su nombre y límites mínimo y máximo de temperatura.",
      "Si eres administrador, usa Configurar fármaco refrigerado para definir el rango de conservación de cada presentación y su referencia de respaldo.",
      "En el equipo correspondiente, pulsa Registrar lectura e ingresa las temperaturas mínima y máxima observadas, la fecha y hora y la referencia o comentario disponible.",
      "Revisa los incidentes y sus unidades afectadas. Si tienes permiso para resolverlos, usa Registrar decisión para mantener la cuarentena, liberar las unidades o confirmar su baja, con motivo y respaldo.",
      "Consulta el historial de lecturas y de incidentes para revisar las temperaturas registradas, el operador y las decisiones tomadas.",
    ],
    detalles: [
      {
        titulo: "Rangos de temperatura",
        texto:
          "Los valores se expresan en °C. El rango configurado del equipo y las condiciones de conservación del producto son datos distintos. Usa la referencia correspondiente a cada presentación; el sistema no determina sus condiciones de conservación.",
      },
      {
        titulo: "Lecturas e incidentes",
        texto:
          "Una lectura fuera del rango aplicable puede abrir un incidente y poner existencias afectadas en cuarentena. También pueden registrarse incidentes durante una recepción o un traspaso de productos refrigerados.",
      },
      {
        titulo: "Cuarentena y decisiones",
        texto:
          "Las unidades en cuarentena no están disponibles para vender o dispensar. Registrar una lectura dentro de rango no las libera por sí solo: revisa el incidente y registra la decisión autorizada con su respaldo.",
      },
      {
        titulo: "Ubicaciones y alcance",
        texto:
          "Cada equipo se asocia a una ubicación exclusiva. En Farmacia Privada, administra sus bodegas y vitrinas desde Sucursales y Ubicaciones; los datos visibles dependen de tu sucursal y los permisos de tu cuenta.",
      },
    ],
  },
  panel: {
    titulo: "Panel",
    descripcion:
      "Consulta un resumen de las ventas y del estado del inventario de la farmacia privada.",
    pasos: [
      "Selecciona el período disponible para revisar los indicadores.",
      "Consulta la evolución de ventas, los medios de pago y los productos más vendidos.",
      "Revisa las alertas de inventario y las ventas recientes para identificar qué necesita atención.",
    ],
    detalles: [
      {
        titulo: "Alcance de los datos",
        texto:
          "Los resultados dependen de tu sucursal y de los permisos de tu perfil. Los indicadores resumen las operaciones registradas en el sistema.",
      },
    ],
  },
  "stocks-y-lotes": {
    titulo: "Stocks y Lotes",
    descripcion:
      "Consulta y registra las existencias de cada producto, separadas por lote y ubicación.",
    pasos: [
      "Busca por producto, código de barras, lote, ubicación o estado. Pulsa una cabecera para ordenar la tabla.",
      "Usa el botón de nuevo stock para registrar el producto, lote, fechas, ubicación y cantidad recibida.",
      "Abre las acciones de una fila para consultar o editar sus datos. Revisa el estado del lote antes de utilizar sus unidades.",
      "Accede a Segregar productos para apartar unidades o a Auditoría FEFO para revisar y conciliar existencias.",
    ],
    detalles: [
      {
        titulo: "Stock físico y disponible",
        texto:
          "La cantidad física puede incluir unidades bloqueadas. Un lote vencido, retenido o pendiente de revisión no equivale a stock disponible para vender.",
      },
      {
        titulo: "Lote y vencimiento",
        texto:
          "Copia el número de lote y el vencimiento del envase. FEFO significa que se prioriza la salida de los lotes aptos que vencen primero.",
      },
    ],
  },
  "generador-de-etiquetas": {
    titulo: "Generador de etiquetas",
    descripcion:
      "Prepara e imprime etiquetas de productos con código de barras, lote y vencimiento.",
    pasos: [
      "Busca un producto por nombre o código, selecciónalo y agrégalo a la lista.",
      "Si no tiene código de barras, utiliza la opción para generar un código interno.",
      "Selecciona el lote y la ubicación, indica cuántas etiquetas necesitas y elige la orientación.",
      "Completa temperatura y fotosensibilidad si corresponde. Comprueba la vista previa y pulsa Imprimir.",
    ],
    detalles: [
      {
        titulo: "Cantidad y vista previa",
        texto:
          "Puedes imprimir hasta 200 etiquetas por tanda. La vista previa muestra una etiqueta por fila; la impresión incluye la cantidad de copias indicada.",
      },
      {
        titulo: "Datos de la etiqueta",
        texto:
          "El vencimiento proviene del lote seleccionado. Imprimir una etiqueta no registra una entrada ni modifica las cantidades de stock.",
      },
    ],
  },
  "otros-productos": {
    titulo: "Otros Productos",
    descripcion:
      "Administra el catálogo de productos que no son medicamentos y consulta su stock físico.",
    pasos: [
      "Busca por nombre, código o categoría y ordena los resultados desde las cabeceras.",
      "Agrega un producto con sus datos de identificación, categoría y precio cuando tu perfil tenga permiso.",
      "Utiliza las acciones para ver o editar la ficha y acceder a sus etiquetas.",
    ],
    detalles: [
      {
        titulo: "Catálogo y existencias",
        texto:
          "Crear una ficha no agrega unidades al inventario. Registra sus existencias en Stocks y Lotes.",
      },
    ],
  },
  "sucursales-y-ubicaciones": {
    titulo: "Sucursales y Ubicaciones",
    descripcion:
      "Organiza ciudades o zonas, sus sucursales y las bodegas o vitrinas de cada local.",
    pasos: [
      "Crea una ubicación geográfica, por ejemplo Temuco, y selecciona todas las sucursales que pertenecen a esa ciudad. Puedes marcar varias casillas.",
      "Crea una sucursal o edita una existente para indicar su ciudad o zona, su nombre, días de alerta y procedimiento.",
      "Crea las ubicaciones de inventario de tipo Bodega o Vitrina dentro de cada sucursal. Usa Editar para cambiar su nombre o tipo.",
      "Usa Desactivar para dejar un registro fuera de nuevas operaciones y Reactivar para habilitarlo otra vez. El historial y las existencias se conservan.",
    ],
    detalles: [
      {
        titulo: "Ciudad, sucursal e inventario",
        texto:
          "Una ciudad puede tener varias sucursales. Cada bodega o vitrina pertenece a una sola sucursal para mantener separado su stock. Si necesitas mover unidades a otra sucursal, registra un traspaso físico.",
      },
      {
        titulo: "Desactivación",
        texto:
          "Una sucursal o ubicación de inventario inactiva no se utiliza en nuevas recepciones ni ventas. Para desactivar una ciudad, primero desactiva o reasigna sus sucursales activas. Eliminar es permanente y solo se permite cuando el registro no tiene dependencias.",
      },
      {
        titulo: "Umbrales de alerta en días",
        texto:
          "Son los días que faltan para el vencimiento a partir de los cuales un lote requiere atención. Escribe números enteros separados por comas, por ejemplo: 7, 30. Se permiten de 1 a 10 valores entre 0 y 730. Actualmente, la lista de próximos a vencer y las notificaciones toman el mayor umbral; no representan avisos independientes programados para cada día.",
      },
      {
        titulo: "Referencia de procedimiento",
        texto:
          "Escribe el nombre, código o versión del procedimiento interno aprobado por el director técnico, por ejemplo: POE-FEFO-01, versión 2. El campo guarda una referencia escrita; no adjunta ni valida automáticamente un documento.",
      },
      {
        titulo: "Excepciones FEFO y reingreso",
        texto:
          "Las casillas indican si el procedimiento permite excepciones al orden de salida por vencimiento o reincorporar devoluciones revisadas. Si activas cualquiera de ellas, debes registrar una referencia de al menos 5 caracteres. Estas opciones no reemplazan los permisos ni la revisión de cada operación.",
      },
    ],
  },
  "cuarentena-sanitaria": {
    titulo: "Cuarentena Sanitaria",
    descripcion:
      "Revisa unidades bloqueadas por daño, contaminación o sospecha de calidad.",
    pasos: [
      "Busca la existencia y revisa el lote, la cantidad retenida y el motivo del caso.",
      "Utiliza la etiqueta para identificar físicamente las unidades apartadas.",
      "Si tienes permiso para resolver, registra la decisión de liberar o rechazar las unidades con su motivo.",
      "Consulta el historial para revisar casos resueltos.",
    ],
    detalles: [
      {
        titulo: "Origen de los casos",
        texto:
          "La retención se registra desde Segregar Productos. Mientras el caso siga abierto, esas unidades permanecen bloqueadas para su venta.",
      },
    ],
  },
  "cuarentena-transitoria": {
    titulo: "Cuarentena Transitoria",
    descripcion:
      "Controla unidades retenidas mientras se aclara una duda de rotulación, embalaje o recepción.",
    pasos: [
      "Busca el producto y revisa el motivo por el que se apartaron las unidades.",
      "Imprime su etiqueta si necesitas identificar la retención en la ubicación física.",
      "Después de verificar el caso, registra la liberación o el rechazo con un motivo si tu perfil lo permite.",
      "Usa el historial para consultar las decisiones anteriores.",
    ],
    detalles: [
      {
        titulo: "Retención temporal",
        texto:
          "Los casos se crean desde Segregar Productos. Las unidades retenidas no quedan disponibles para vender hasta que se resuelva su situación.",
      },
    ],
  },
  "segregar-productos": {
    titulo: "Segregar Productos",
    descripcion:
      "Aparta una cantidad concreta de una existencia e identifica su situación con una etiqueta.",
    pasos: [
      "Busca y selecciona la existencia verificando producto, lote y ubicación.",
      "Indica cuántas unidades vas a apartar y el motivo.",
      "Selecciona el destino que corresponda, como cuarentena sanitaria o transitoria, y confirma el registro.",
      "Identifica físicamente las unidades y consulta su seguimiento en el módulo de destino.",
    ],
    detalles: [
      {
        titulo: "Segregación física",
        texto:
          "El registro en el sistema debe corresponder a las unidades que realmente apartas. Revisa la cantidad disponible antes de confirmar.",
      },
    ],
  },
  "productos-vencidos": {
    titulo: "Productos Vencidos",
    descripcion:
      "Identifica existencias cuyo vencimiento se cumplió y registra su retiro físico.",
    pasos: [
      "Busca el producto y comprueba lote, fecha, ubicación y cantidad.",
      "Utiliza la etiqueta para identificar las unidades vencidas.",
      "Retira físicamente las unidades y registra la cantidad y el motivo mediante la acción de retiro.",
    ],
    detalles: [
      {
        titulo: "Retiro de existencias",
        texto:
          "Las unidades vencidas no se pueden vender. Confirma el retiro únicamente después de comprobar la cantidad física; el registro modifica el inventario.",
      },
    ],
  },
  "retiro-de-mercado": {
    titulo: "Retiro de Mercado",
    descripcion: "Registra alertas de retiro y bloquea los lotes afectados.",
    pasos: [
      "Revisa las alertas existentes antes de registrar una nueva.",
      "Selecciona el producto y el lote afectado, e indica la referencia y el motivo de la alerta.",
      "Confirma el retiro y verifica las existencias afectadas para coordinar su separación física.",
    ],
    detalles: [
      {
        titulo: "Alcance del bloqueo",
        texto:
          "El retiro afecta al lote indicado. Comprueba cuidadosamente el número de lote antes de confirmar; las unidades retiradas no deben usarse en el POS.",
      },
    ],
  },
  "productos-rechazados": {
    titulo: "Productos Rechazados",
    descripcion:
      "Registra productos rechazados y conserva el motivo para su seguimiento con el proveedor.",
    pasos: [
      "Consulta los rechazos registrados y sus datos de producto, lote y proveedor.",
      "Filtra por pendientes, devueltos o todos. Los rechazos de recepción se registran al recibir una compra.",
      "Selecciona los rechazos pendientes del mismo proveedor y pulsa Devolver al proveedor para emitir su devolución.",
    ],
    detalles: [
      {
        titulo: "Motivo del rechazo",
        texto:
          "Consulta el motivo y el detalle registrados durante la recepción. Solo se pueden agrupar rechazos pendientes del mismo proveedor en una devolución; después puedes seguir su nota de crédito en Devoluciones a Proveedor.",
      },
    ],
  },
  "devoluciones-a-proveedor": {
    titulo: "Devoluciones a Proveedor",
    descripcion:
      "Da seguimiento a las devoluciones enviadas al proveedor y a sus documentos asociados.",
    pasos: [
      "Revisa las devoluciones registradas y su estado.",
      "Pulsa Devolver desde stock, selecciona el proveedor e indica las unidades vencidas o retiradas que vas a enviar. Al emitirla, esas unidades salen del stock.",
      "Completa la guía si corresponde. Cuando llegue la nota de crédito, usa Registrar nota para guardar su número y monto y cerrar la devolución.",
    ],
    detalles: [
      {
        titulo: "Documentos de seguimiento",
        texto:
          "La guía identifica el despacho y la nota de crédito registra la referencia y el monto informado por el proveedor. Los rechazos en recepción se devuelven desde Productos Rechazados y se siguen aquí. Comprueba los datos con los documentos recibidos.",
      },
    ],
  },
  "productos-y-empaques": {
    titulo: "Productos y Empaques",
    descripcion:
      "Mantén las fichas del catálogo que utilizan el inventario, las compras y el POS.",
    pasos: [
      "Busca productos por nombre, código, categoría o principio activo y ordena la tabla desde las cabeceras.",
      "Crea o edita la ficha. Consulta el ISP para completar el registro sanitario, la condición de venta, la presentación y la conservación.",
      "Consulta el detalle desde las acciones de la fila y utiliza el acceso a etiquetas para preparar su rotulación.",
    ],
    detalles: [
      {
        titulo: "Condición de venta",
        texto:
          "Selecciona la condición de venta aprobada para la presentación. Registra el control legal, cuando corresponda, desde Libro de Controlados.",
      },
      {
        titulo: "Precio y stock",
        texto:
          "El precio pertenece a la ficha del producto. Las cantidades, los lotes y sus vencimientos se registran en Stocks y Lotes.",
      },
    ],
  },
  proveedores: {
    titulo: "Proveedores",
    descripcion:
      "Administra los proveedores utilizados en compras, rechazos y devoluciones.",
    pasos: [
      "Consulta el listado y comprueba si el proveedor ya está registrado.",
      "Crea o edita su RUT, razón social, nombre de fantasía y datos de contacto.",
      "Revisa su estado antes de utilizarlo en una nueva compra.",
    ],
    detalles: [
      {
        titulo: "Identificación y contacto",
        texto:
          "La razón social y el RUT identifican al proveedor. El nombre de fantasía facilita reconocerlo y los datos de contacto permiten gestionar pedidos y devoluciones.",
      },
    ],
  },
  compras: {
    titulo: "Compras",
    descripcion:
      "Crea órdenes de compra y registra la recepción de los productos solicitados.",
    pasos: [
      "Selecciona el proveedor y agrega productos con su cantidad y costo unitario.",
      "Revisa la orden y registra su envío cuando corresponda.",
      "Al recibirla, registra las cantidades aceptadas o rechazadas y los datos de lote, vencimiento y ubicación solicitados.",
      "Consulta si la recepción quedó completa, parcial o pendiente de revisión.",
    ],
    detalles: [
      {
        titulo: "Recepción y revisión",
        texto:
          "Crear una orden no equivale a recibir stock. Las líneas pendientes de verificación deben revisarse desde Auditoría FEFO antes de quedar disponibles para vender.",
      },
    ],
  },
  convenios: {
    titulo: "Convenios",
    descripcion:
      "Configura convenios de descuento y vincula a los clientes que pueden utilizarlos.",
    pasos: [
      "Crea o revisa el convenio, su porcentaje de descuento y su estado.",
      "Asocia al cliente mediante su RUT y los datos solicitados.",
      "En el POS, identifica al cliente y comprueba el descuento aplicado antes de cobrar.",
    ],
    detalles: [
      {
        titulo: "Porcentaje",
        texto:
          "El porcentaje representa el descuento del convenio. Verifica el estado del convenio y la asociación del cliente si el POS no encuentra el beneficio esperado.",
      },
    ],
  },
  marcas: {
    titulo: "Marcas",
    descripcion:
      "Organiza las marcas del catálogo y asígnalas a los productos.",
    pasos: [
      "Revisa las marcas existentes para evitar registros duplicados.",
      "Crea o edita la marca con los datos del formulario.",
      "Utiliza la sección de asignación para vincular productos con su marca.",
    ],
    detalles: [
      {
        titulo: "Marca y proveedor",
        texto:
          "La marca identifica el producto en el catálogo. El proveedor se administra por separado y corresponde a quien abastece la compra.",
      },
    ],
  },
  usuarios: {
    titulo: "Usuarios",
    descripcion:
      "Administra las cuentas que pueden ingresar a la farmacia privada.",
    pasos: [
      "Busca a la persona en la tabla y consulta su estado y rol.",
      "Crea un usuario con sus datos de identificación, correo, contraseña, rol y sucursal cuando corresponda.",
      "Utiliza las acciones para consultar o editar la cuenta y revisa los cambios antes de guardarlos.",
    ],
    detalles: [
      {
        titulo: "Rol y sucursal",
        texto:
          "El rol determina las pantallas y operaciones disponibles. La sucursal asignada delimita las existencias y operaciones que puede utilizar la cuenta.",
      },
    ],
  },
  roles: {
    titulo: "Roles",
    descripcion:
      "Define los permisos que comparten las cuentas asignadas a cada rol.",
    pasos: [
      "Consulta los roles existentes y cuántos usuarios utilizan cada uno.",
      "Crea o edita un rol y selecciona los permisos de las vistas y operaciones que necesita.",
      "Guarda los cambios y asigna el rol a las cuentas desde Usuarios.",
    ],
    detalles: [
      {
        titulo: "Permisos de operación",
        texto:
          "Acceder a un módulo no siempre permite ejecutar todas sus acciones. Operaciones como liberar inventario, autorizar excepciones FEFO o anular ventas tienen permisos específicos. Los cambios del rol afectan a sus usuarios asociados.",
      },
    ],
  },
  "auditoria-fefo": {
    titulo: "Auditoría FEFO",
    descripcion:
      "Verifica el inventario y su trazabilidad para priorizar la salida de los lotes que vencen primero.",
    pasos: [
      "Filtra las existencias para revisar vencidos, próximos a vencer o registros pendientes.",
      "Compara producto, lote, vencimiento, cantidad y ubicación con el envase y la documentación física.",
      "Utiliza la conciliación y las acciones de revisión, bloqueo o traspaso según corresponda y según tus permisos.",
      "Consulta los movimientos del lote para conocer sus entradas y salidas.",
    ],
    detalles: [
      {
        titulo: "FEFO",
        texto:
          "Significa que el lote apto con vencimiento más próximo se utiliza primero. Una excepción requiere que el procedimiento de la sucursal y el permiso del usuario la permitan.",
      },
      {
        titulo: "Devoluciones",
        texto:
          "Registrar una devolución física no la reincorpora automáticamente al stock vendible. Debe pasar la revisión correspondiente y estar autorizada por la configuración de la sucursal.",
      },
    ],
  },
  "inventario-historico": {
    titulo: "Inventario Histórico",
    descripcion:
      "Consulta los movimientos registrados sobre las existencias y sus responsables.",
    pasos: [
      "Selecciona el período y el tipo de movimiento: entrada, salida, ajuste o traspaso.",
      "Busca el producto o lote de interés.",
      "Revisa la fecha, cantidad, ubicación, motivo y responsable en cada movimiento y consulta los totales del período.",
    ],
    detalles: [
      {
        titulo: "Historial y stock actual",
        texto:
          "Esta pantalla explica los cambios del inventario. Para conocer las cantidades actuales o registrar existencias, utiliza Stocks y Lotes.",
      },
    ],
  },
  "historial-y-reportes": {
    titulo: "Historial y Reportes",
    descripcion:
      "Consulta ventas registradas y exporta la información disponible para tu perfil.",
    pasos: [
      "Revisa el resumen de ventas y busca una operación en el historial disponible.",
      "Abre una venta para consultar sus productos, cantidades, lotes y datos de pago.",
      "Para exportar, selecciona el tipo de reporte, completa el rango de fechas cuando corresponda y utiliza el formato disponible.",
    ],
    detalles: [
      {
        titulo: "Acceso a reportes",
        texto:
          "Los reportes y el historial se muestran según tus permisos. Los resúmenes de ventas y los movimientos de inventario tienen finalidades distintas; comprueba el tipo y el período antes de exportar.",
      },
    ],
  },
  "caja-del-dia": {
    titulo: "Caja del Día",
    descripcion: "Consulta los cobros del día y administra tu turno de caja.",
    pasos: [
      "Revisa las ventas del día, la cantidad de tickets y la distribución por medio de pago.",
      "Abre tu turno indicando el monto inicial antes de operar cuando corresponda.",
      "Registra los ingresos o egresos de caja con su motivo.",
      "Al cerrar el turno, cuenta el efectivo, registra el monto contado y revisa la diferencia y las observaciones.",
    ],
    detalles: [
      {
        titulo: "Resumen y turno",
        texto:
          "El resumen del día considera la fecha de Chile. El turno corresponde a tu apertura y cierre; los pagos con tarjeta o transferencia no son efectivo físico en caja.",
      },
    ],
  },
  recetas: {
    titulo: "Recetas",
    descripcion:
      "Consulta las recetas registradas, sus dispensaciones y los rechazos de revisión.",
    pasos: [
      "Busca la receta con los filtros disponibles y revisa sus datos de paciente, prescriptor, fechas y estado.",
      "Consulta las cantidades prescritas y dispensadas para comprobar lo utilizado.",
      "Para registrar y revisar una receta vinculada a una venta, utiliza el POS.",
      "Revisa los rechazos y sus motivos cuando necesites conocer por qué una receta no fue aceptada.",
    ],
    detalles: [
      {
        titulo: "Registro y validación",
        texto:
          "La consulta de una receta no sustituye su revisión. El POS solicita la información y los permisos correspondientes según la condición de venta del producto.",
      },
    ],
  },
  "libro-controlados": {
    titulo: "Libro de Controlados",
    descripcion:
      "Consulta y revisa los movimientos de medicamentos sujetos a control.",
    pasos: [
      "Revisa los registros y el resumen por medicamento.",
      "Comprueba las entradas, salidas, saldos y referencias vinculadas a las recetas o ventas.",
      "Utiliza las opciones de firma o ajuste únicamente si tu perfil tiene el permiso correspondiente y registra el motivo solicitado.",
    ],
    detalles: [
      {
        titulo: "Firma y saldo",
        texto:
          "La firma identifica al profesional que revisa el registro. Un ajuste debe expresar su motivo y conciliarse con las existencias y los documentos correspondientes.",
      },
    ],
  },
  "punto-de-venta": {
    titulo: "POS · Punto de venta",
    descripcion:
      "Prepara y confirma ventas utilizando el catálogo y los lotes disponibles de tu sucursal.",
    pasos: [
      "Busca o escanea el producto y agrégalo a la venta con la cantidad solicitada.",
      "Revisa los lotes asignados por vencimiento y completa la receta cuando la condición de venta la requiera.",
      "Identifica al cliente si utiliza convenio y comprueba productos, cantidades, descuentos y total.",
      "Selecciona el medio de pago, completa los datos de cobro y confirma la venta. Consulta la operación en Historial y Reportes.",
    ],
    detalles: [
      {
        titulo: "Disponibilidad y FEFO",
        texto:
          "El sistema utiliza existencias aptas y prioriza los lotes que vencen primero. Las unidades vencidas, bloqueadas o pendientes de revisión no se consideran disponibles para vender.",
      },
      {
        titulo: "Confirmación",
        texto:
          "Preparar el carrito no registra una venta. Al confirmarla se guarda la operación y se descuentan las unidades correspondientes del inventario.",
      },
    ],
  },
  "mi-perfil": {
    titulo: "Mi perfil",
    descripcion: "Consulta y actualiza los datos de tu propia cuenta.",
    pasos: [
      "Revisa tus datos personales y de contacto.",
      "Actualiza los campos habilitados y tu foto si lo necesitas.",
      "Guarda los cambios y comprueba la confirmación del formulario.",
    ],
    detalles: [
      {
        titulo: "Acceso y permisos",
        texto:
          "Tu rol y los permisos de operación los administra la persona encargada de Usuarios y Roles.",
      },
    ],
  },
  configuracion: {
    titulo: "Configuración",
    descripcion:
      "Revisa la configuración de tu cuenta y los campos que tu perfil puede modificar.",
    pasos: [
      "Comprueba los datos que muestra el formulario.",
      "Modifica los campos habilitados y guarda los cambios.",
    ],
    detalles: [
      {
        titulo: "Configuración de inventario",
        texto:
          "Las sucursales, ubicaciones y alertas de vencimiento se administran en Sucursales y Ubicaciones. Los accesos se gestionan en Usuarios y Roles.",
      },
    ],
  },
} satisfies Record<ModuloConAyuda, AyudaModulo>;

export type { ModuloConAyuda } from "./titulos-ayuda";
