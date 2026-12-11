# Sistema de Farmacias — aplicación Next.js

El frontend y las rutas API viven en este mismo proyecto. Next.js atiende las páginas y el backend mediante Route Handlers; Prisma se conecta a farmacia_privada y farmacia_asistencial en PostgreSQL Docker.

## Inicio

Desde la raíz del proyecto, en PowerShell:

    npm ci
    npm run db:up
    npm run db:deploy
    npm run dev

Abre http://localhost:3000. La comprobación de ambas bases está disponible en http://localhost:3000/api/health.

Para reproducir los datos de demostración de farmacia privada en una instalación nueva, después de `db:deploy` ejecuta:

    npm run demo:precios:privada
    npm run demo:pos:privada

La migración agrega los 40 nombres de medicamentos. El primer comando asigna precios **ficticios** a los que aún no tengan precio. El segundo crea tres productos `DEMO-POS-001` a `DEMO-POS-003` con precio, lote vigente y stock para ensayar ventas. Los scripts no duplican ni reemplazan datos existentes. Las ventas y otros cambios hechos directamente en PostgreSQL local no se suben a GitHub.

La planilla integrada de Chile está reproducida en `prisma/data/medicamentos-chile.json`. Después de aplicar las migraciones, importa sus 45 fichas con:

    npm run import:medicamentos:chile

La importación crea los 5 medicamentos faltantes y actualiza las fichas de los 40 existentes. El ejemplo de registro ISP, concentración y condición de venta queda en `FichaMedicamentoChile`, separado de la ficha genérica. No cambia el código de barras, precio, stock ni la condición de venta usada por el POS. Los campos pendientes de verificación quedan vacíos.

## Bases de datos y Prisma

Las dos bases usan configuraciones, esquemas, migraciones y clientes independientes:

- farmacia_privada: prisma.privada.config.ts y prisma/privada/
- farmacia_asistencial: prisma.asistencial.config.ts y prisma/asistencial/

El procedimiento de respaldo, restauración aislada y conciliación durante caídas está en [Continuidad operativa](docs/CONTINUIDAD.md). El módulo **Contingencia** está en `/{farmacia}/contingencia`.

**Farmacovigilancia** está en `/{farmacia}/farmacovigilancia`. Usa datos ficticios para registrar sospechas de RAM, agregar el lote al conocerlo, asignar un referente y guardar seguimientos. El referente puede descargar una ficha interna después de la revisión. La notificación simulada exige un folio `SIM-…` o un adjunto del propio caso y queda en la bitácora. La aplicación no se comunica con el ISP.

Los esquemas iniciales guardan medicamentos, categorías, lotes, stock, ubicaciones y movimientos. Para ver una base en Prisma Studio:

    npm run prisma:studio:privada
    npm run prisma:studio:asistencial

Detén el primer Studio con Ctrl+C antes de iniciar el otro.

## Páginas

- /: pantalla de selección entre farmacia privada y asistencial.
- /login/privada y /login/asistencial: acceso con correo o RUT y contraseña.
- /privada: módulo de farmacia privada.
- /asistencial: módulo de farmacia asistencial.
- /api/health: Route Handler de Next que consulta las dos bases.

El backend Express anterior ya no se inicia por separado. El panel muestra las áreas previstas; los demás endpoints CRUD se implementarán en Route Handlers de Next.

## Organización del código

La estructura sigue las convenciones de APPCONSTANCIAS: rutas agrupadas, componentes junto a su sección y servicios de servidor en `lib`.

```text
src/
  app/
    page.tsx                     # Selección de farmacia
    page.module.css
    layout.tsx                   # HTML y estilos base
    globals.css
    login/                       # Formulario, esquema y operaciones de acceso
      [pharmacy]/page.tsx        # Login de cada farmacia
      _components/              # Formulario y estilos INACAP
    (dashboard)/                 # Grupo que no modifica las URLs
      _components/
        app-shell.tsx            # Marco compartido y estado del lateral
        app-navbar.tsx           # Navbar y menú del usuario
        app-sidebar.tsx          # Lateral de escritorio y diálogo móvil
        app-sidebar-trigger.tsx  # Botón para abrir y cerrar
        sidebar-nav.tsx          # Enlaces y selección activa
        app-shell.module.css
      [farmacia]/                  # Rutas compartidas de Privada y Asistencial
        layout.tsx               # Sesión y marco compartido
        page.tsx                 # Redirige al Panel
        privada.css              # Estilos limitados a .private-module
        panel/
        punto-de-venta/
          _components/
            punto-de-venta.tsx
        productos-y-empaques/
          etiquetas/
        stocks-y-lotes/
        historial-y-reportes/
          [id]/
        caja-del-dia/
        compras/
        proveedores/
        usuarios/
          _components/
            users-table.tsx
        sin-acceso/
    api/
      auth/[pharmacy]/route.ts   # Inicio y cierre de sesión
      health/route.ts            # Estado de ambas bases
  lib/
    auth/                        # Credenciales y sesiones de ambas farmacias
    db/
      prisma-privada.ts
      prisma-asistencial.ts
    private/                     # Autenticación, permisos y acceso de administrador
    types/                       # Tipos de Punto de venta y Usuarios y roles
  generated/                     # Clientes generados por Prisma
```

Los componentes exclusivos de una página van en su carpeta `_components`; los compartidos entre farmacias van en `(dashboard)/_components`. Los estilos visuales propios se mantienen en archivos `.module.css`, junto al componente. `globals.css` contiene solo estilos base. Los futuros endpoints se agregan en `app/api` y las funciones de servidor compartidas en `lib`.

Privada y Asistencial usan el mismo panel, menú y módulos. Cada ruta lee y escribe en la base de su farmacia, con sesión y caché de consultas independientes. Las pantallas pendientes se muestran en ambas.

Los estilos de los módulos están delimitados por `.private-module`; el marco compartido y el login usan CSS Modules.

El navbar ocupa todo el ancho y queda fuera del contenedor que desplaza el sidebar. El logo INACAP y el botón del menú conservan su posición al abrir o cerrar la barra lateral. El lateral comienza debajo del navbar y no muestra el título Farmacia Privada. En móvil, el panel y su fondo se abren por debajo del navbar, manteniendo disponible el mismo botón para cerrarlo.

El lateral abre sus grupos por defecto. Cada grupo se puede plegar y el enlace de la página activa queda resaltado. Las carpetas de las páginas están dentro de `src/app/(dashboard)/[farmacia]`. Las rutas de la tabla también existen bajo `/asistencial`.

| Grupo | Opción | URL |
| --- | --- | --- |
| Acceso directo | Panel | `/privada/panel` |
| Acceso directo | Compras | `/privada/compras` |
| Almacén | Stocks y Lotes | `/privada/stocks-y-lotes` |
| Almacén | Generador de etiquetas | `/privada/generador-de-etiquetas` |
| Almacén | Otros Productos | `/privada/otros-productos` |
| Almacén | Sucursales y Ubicaciones | `/privada/sucursales-y-ubicaciones` |
| Almacén | Cuarentena Sanitaria | `/privada/cuarentena-sanitaria` |
| Almacén | Cuarentena Transitoria | `/privada/cuarentena-transitoria` |
| Segregación de Productos | Segregar Productos | `/privada/segregar-productos` |
| Segregación de Productos | Productos Vencidos | `/privada/productos-vencidos` |
| Segregación de Productos | Retiro de Mercado | `/privada/retiro-de-mercado` |
| Segregación de Productos | Productos Rechazados | `/privada/productos-rechazados` |
| Segregación de Productos | Devoluciones a Proveedor | `/privada/devoluciones-a-proveedor` |
| Administrador | Productos y Empaques | `/privada/productos-y-empaques` |
| Administrador | Proveedores | `/privada/proveedores` |
| Administrador | Usuarios | `/privada/usuarios` |
| Administrador | Roles | `/privada/roles` |
| Administrador | Marcas | `/privada/marcas` |
| Reportes Generales | Auditoría FEFO | `/privada/auditoria-fefo` |
| Reportes Generales | Inventario Histórico | `/privada/inventario-historico` |
| Reportes Generales | Historial y Reportes | `/privada/historial-y-reportes` |
| Reportes Generales | Caja del Día | `/privada/caja-del-dia` |
| Navbar | POS | `/privada/punto-de-venta` |
| Historial y Reportes | Documento de venta | `/privada/historial-y-reportes/<número de venta>` |

`/privada` abre el Panel. `historial`, `reportes`, `ventas` e `indicadores` redirigen a Historial y Reportes. `caja`, `productos`, `stock-y-lotes` y sus demás alias conservan el acceso mediante las redirecciones de `next.config.ts`. Las API conservan sus URLs y las claves de permisos conservan sus valores para mantener la compatibilidad con las integraciones y roles guardados.

### Formato del código

Se usa Biome 2.3.6 con el estilo de APPCONSTANCIAS: sangría de dos espacios, imports organizados y JSX legible en varias líneas. ESLint mantiene la revisión de reglas de React y Next.js.

```sh
npm run format        # Ordenar imports y aplicar formato
npm run format:check  # Comprobar formato sin modificar archivos
npm run check         # Validar esquemas, tipos y reglas de código
```

`.editorconfig` mantiene la sangría, UTF-8 y finales de línea consistentes. El formateador excluye clientes generados, datos originales y migraciones ya aplicadas. Los esquemas Prisma se ordenan con `prisma format`, sin modificar la base de datos.

La migración de catálogo integrada admite que `codigoCatalogo` ya exista por la carga de Isidora y completa ATC y fuente sin reemplazar medicamentos. Se conserva `datosCatalogo` junto con las nuevas fichas y tablas de ventas. En una base que ya haya aplicado la versión original de `202611090002_catalogo_inicial`, revisar el historial de migraciones antes de usar `prisma migrate dev`, porque esta rama adapta esa migración para compatibilizar las dos cargas.

## Usuarios y Roles

El menú de usuario incluye **Ver mi perfil** en `/privada/mi-perfil` y `/asistencial/mi-perfil`. Muestra los datos de la cuenta y permite agregar, cambiar o quitar la foto que aparece en el navbar. La foto se guarda en la base de la farmacia correspondiente. Para habilitarla, aplica `npm run db:deploy` y regenera los clientes con `npm run prisma:generate`.

La campana junto al perfil muestra alertas vigentes según los permisos de la cuenta. Incluye lotes vencidos o próximos a vencer, stock bajo y cuarentenas pendientes. En Farmacia Privada también muestra retiros de mercado activos y compras atrasadas. Cada alerta abre el módulo correspondiente.

El menú del usuario en el navbar incluye **Configuración**, que abre `/privada/configuracion` en una nueva pestaña. Cualquier usuario autenticado puede editar allí sus propios datos y contraseña, con el mismo formulario y validaciones de Usuarios. El formulario compartido está en `src/components/user-profile-form.tsx`. El rol y el estado de la cuenta son de solo lectura. `PATCH /api/privada/perfil` obtiene la cuenta desde la sesión, rechaza identificadores ajenos y campos de rol/estado, y nunca devuelve hashes. La gestión de roles y la edición de roles asignados siguen reservadas al Administrador en las rutas administrativas.

`/privada/usuarios` conserva la tabla de usuarios, el modal **Crear usuario** y sus acciones de ver detalles, editar y eliminar. La edición individual está en `/privada/usuarios/editar?usuario=ID`.

`/privada/roles` tiene su propia tabla con ID, nombre, descripción, vistas permitidas y cantidad de usuarios asignados. Usa el mismo componente `DataTable`, con búsqueda, ordenación, carga progresiva, virtualización, esqueletos y estados vacíos/de error. **Crear rol** y **Editar Roles** abren un modal con nombre, descripción y vistas permitidas, usando la misma estructura de formulario que Crear usuario. El menú de acciones solo incluye **Editar Roles** y **Eliminar Roles**; eliminar requiere confirmación.

Usuarios y Roles aparecen por separado en el sidebar, en ese orden. Las rutas anteriores `/privada/usuarios-y-roles` y `/privada/usuarios-y-roles/editar?usuario=ID` redirigen a sus equivalentes en `/privada/usuarios`, conservando los parámetros. El componente histórico de gestión combinada se conserva en `usuarios/_components/usuarios-y-roles.tsx`, fuera de las vistas nuevas.

Los componentes exclusivos están en `usuarios/_components` y `roles/_components`. La tabla y los estilos compartidos están en `src/components/data-table.tsx` y `src/components/admin-table.module.css`. Radix proporciona los modales y menús; React Hook Form y Zod validan los formularios y Sonner muestra las notificaciones.

Las API de usuarios y roles mantienen la respuesta de array sin parámetros. Con `?page=0` devuelven `{ data, totalRows, nextPage }` y admiten `pageSize`, `search`, `sort` y `direction`. Todas las operaciones requieren Administrador. No se puede modificar ni eliminar el rol Administrador, asignar permisos administrativos a otros roles ni eliminar roles con usuarios asignados. Las claves de permisos existentes se conservan.

En Privada, **Usuarios → Mostrar solo usuarios sin sucursal asignada** lista las cuentas de trabajadores pendientes. El administrador asigna el local desde Editar. Una cuenta antigua sin asignación conserva su perfil y puede desactivarse. Para activarla u operar en un local debe tener una sucursal válida. El Administrador tiene alcance en todos los locales.

| Tipo de acceso | Permisos y alcance en Privada |
| --- | --- |
| Consulta | `ventas` para historial y comprobantes, `inventario` para stock y cuarentena, y los permisos de cada vista de reportes. Las consultas operativas devuelven los registros del local asignado. |
| Ejecución | `pos` para preparar y confirmar ventas, `inventario` para operaciones de stock, `compras` para recepción y devoluciones a proveedor, y `caja` para el turno propio. Los destinos y existencias que participan en la operación deben pertenecer al local del operador. |
| Aprobación | `inventario_liberar` para resolver cuarentena y conciliaciones, `ventas_anular` para anular y `devoluciones` para recibir devoluciones de ventas. Los cambios en lotes compartidos entre locales requieren intervención del Administrador. |
| Exportación | Cada reporte verifica su permiso. Las exportaciones de ventas, productos vendidos, inventario y recetas aplican el mismo alcance por local. |

El catálogo maestro, las órdenes de compra, las alertas sanitarias de retiro y el libro de controlados son registros compartidos de Privada con permisos propios. Los registros históricos de venta o inventario sin sucursal identificable quedan disponibles al Administrador, según los permisos existentes de cada sección. Asistencial conserva su modelo de permisos sin asignación por sucursal.

`node scripts/test-roles.mjs` verifica la API de roles con una base simulada, sin modificar datos reales. `scripts/test-users.mjs` mantiene las pruebas HTTP de usuarios, recibiendo credenciales administradoras por stdin.

Crear usuario formatea automáticamente los puntos y el guion del RUT. El teléfono móvil muestra `+56 9` fijo y permite ingresar sus ocho dígitos restantes, guardando el número completo. Al editar teléfonos fijos existentes se conserva su formato completo. La casilla Usuario activo se alinea con el campo de contraseña sin desplazarse por sus mensajes de validación; en pantallas pequeñas pasa debajo.

Crear usuario reutiliza los validadores ArkType y los requisitos de contraseña de APPCONSTANCIAS (`src/lib/types/users.ts`), integrados con React Hook Form y el esquema compartido de la API. El RUT exige puntos y guion y también verifica el dígito con módulo 11; admite K/k y se guarda con K mayúscula. El correo se valida y normaliza a minúsculas. APPCONSTANCIAS no contiene una regla de teléfono: aquí es opcional, admite nueve dígitos chilenos con prefijo +56 opcional y espacios, paréntesis o guiones, y se guarda con +56. La contraseña exige ocho caracteres, mayúscula, minúscula, número y carácter especial, con máximo 72 bytes por bcrypt. En edición, vacía conserva la actual. `node scripts/test-user-validation.mjs` verifica estas reglas y su aplicación en la API sin crear usuarios reales.

## Dashboard del Panel

`/privada/panel` muestra indicadores de ventas, operaciones, ticket promedio y unidades disponibles. El selector de 7, 14 y 30 días actualiza el gráfico diario, la comparación con el período anterior, la distribución por medios de pago, los productos más vendidos y las ventas recientes. Los cálculos usan fechas de Chile y datos reales de los últimos 60 días; los períodos sin ventas muestran estados vacíos y no incluyen datos de demostración.

El inventario resume las existencias actuales y sus alertas de stock mínimo y vencimiento. Las unidades disponibles excluyen lotes vencidos y productos inactivos. Los gráficos SVG y CSS son interactivos y adaptables, con valores accesibles y sin dependencias adicionales. El botón Actualizar recarga los datos del servidor existente. `node scripts/test-panel.mjs` verifica períodos, comparaciones, pagos, productos, fechas e inventario con datos simulados.

## Productos

`/privada/productos-y-empaques` usa la misma tabla que Usuarios y Stocks y Lotes, con búsqueda, ordenación, carga progresiva, virtualización y estados de carga/error. Conserva las tarjetas de Productos, Sin precio, Sin código de barras y Sin clasificar.

**Añadir productos** abre un modal con nombre, códigos de barras/catálogo/ATC, fuente, principio activo, concentración, forma farmacéutica, categoría existente o nueva, condición de venta, precio en CLP, stock mínimo y estado activo. Una sección desplegable permite ingresar todos los campos manuales de `FichaMedicamentoChile`, incluidos registro ISP, laboratorio, vía de administración, almacenamiento y observaciones. Identificadores, fechas de auditoría y metadatos JSON de importación son administrados por el sistema. Las existencias y los lotes se registran en Stock y lotes.

`GET /api/privada/productos` admite los mismos filtros de paginación que las otras tablas; `opciones=1` entrega categorías. `POST` crea el producto, su ficha y una categoría nueva en una sola transacción. Requiere Administrador o permiso `catalogo`. Se validan importes, cantidades y códigos únicos; los campos opcionales vacíos se guardan como nulos. Añadir un producto actualiza también la tabla y las opciones de inventario. `node scripts/test-products.mjs` prueba estos flujos con una base simulada.

## Stock y lotes

Productos y Stock y lotes incluyen una columna **Acciones** fija a la derecha con **Ver detalles** y **Editar**. En Productos, **Eliminar** solo aparece para Administrador y la API comprueba ese rol; solo se eliminan productos sin lotes ni ventas, con confirmación. Los productos en uso pueden desactivarse desde Editar.

Stock y lotes no permite eliminar registros, ni siquiera como Administrador: no muestra esa opción y DELETE responde 405. Editar permite modificar número de lote, fechas y cantidad, con un motivo obligatorio y registro de ajuste. El lote y sus fechas son compartidos entre ubicaciones. Se comprueba la cantidad anterior para rechazar cambios sobre stock desactualizado. Editar un producto sin lotes abre el formulario para registrar su primer lote con el producto seleccionado.


`/privada/stocks-y-lotes` conserva las tarjetas de Productos, Stock bajo, Vencen en 30 días y Lotes vencidos. La lista usa la misma tabla reutilizable que Usuarios: filtro, ordenación en servidor, carga progresiva, virtualización, esqueletos y estados vacíos/de error. Cada fila representa un lote en una ubicación; los productos sin lotes también aparecen. Las tarjetas resumen el inventario completo, sin depender del filtro ni contar dos veces los lotes repartidos entre ubicaciones.

**Añadir stock** usa el mismo modal y estructura de formulario que Crear usuario. Permite seleccionar producto, número de lote, fabricación opcional, vencimiento, ubicación, cantidad y motivo opcional. Si no existe una ubicación adecuada, puede registrarse una de tipo Bodega o Vitrina. Los lotes existentes conservan sus fechas y la entrada suma unidades. No se aceptan cantidades negativas/fraccionarias, productos inactivos ni lotes vencidos.

`GET /api/privada/stock-y-lotes` admite `page`, `pageSize`, `search`, `sort`, `direction`; con `opciones=1` entrega productos y ubicaciones para el formulario. `POST` registra lote, ubicación, cantidad y movimiento de entrada en una transacción serializable. La página y la API requieren Administrador o el permiso `inventario`. `node scripts/test-stock.mjs` verifica validación, permisos, acumulación, trazabilidad, rollback, métricas, búsqueda y paginación con una base simulada, sin modificar el inventario real.

## Catálogo inicial de medicamentos privados

Los archivos originales están en `prisma/data/`. El TypeScript se conserva como `.source.txt` y se analiza con el parser de TypeScript como datos, sin ejecutarlo. Sus 40 medicamentos coinciden con entradas del JSON, que contiene 45 medicamentos únicos y aporta los detalles de presentación.

Después de aplicar las migraciones de Farmacia Privada:

```sh
npm run db:medicamentos:validar
npm run db:medicamentos:privada
```

La carga afecta únicamente a Farmacia Privada y puede repetirse sin duplicar los registros. Los identificadores `MED-xxx` se guardan en `codigoCatalogo`, separados de `codigoBarra`. `datosCatalogo` conserva los datos originales de ambos archivos, incluidos ATC, registro ISP, laboratorio, almacenamiento y observaciones; estos datos se importan tal como fueron entregados, sin una verificación externa nueva. Nombre, principio activo, concentración, forma farmacéutica y categoría también se guardan en sus campos habituales.

No se generan precios, códigos de barras, lotes ni stock. Los cinco medicamentos sin presentación verificada conservan concentración y forma farmacéutica vacías. Cada carga usa una transacción; si falla una validación, se revierte esa carga sin eliminar registros existentes.



### Cobro y documentos del POS privado

El POS guarda la venta y las salidas de stock por lote vigente en una misma transacción. Usa precios de catálogo con IVA incluido y desglosa la tasa general del 19 % sobre el importe después del descuento. El efectivo muestra el vuelto. Los demás medios registran la confirmación realizada en el terminal o en la cuenta bancaria.

Selecciona comprobante simple o comprobante con datos del cliente antes de confirmar. Desde la confirmación o el historial se puede abrir, imprimir o guardar como PDF. Los comprobantes son internos y sin validez tributaria. La integración con el SII está fuera del alcance del proyecto, no es una funcionalidad pendiente. Se conservan los tipos internos de las ventas anteriores para compatibilidad.

La apertura, los movimientos y el cierre de caja están disponibles. Las devoluciones de clientes se gestionan en `/privada/devoluciones-de-clientes`, también accesible desde el comprobante de venta. Permiten devoluciones parciales o totales, reembolso con descuento proporcional y recepción física pendiente de revisión. En efectivo generan un egreso en el turno abierto; las reversas bancarias se realizan fuera del sistema y se registra su referencia. Las recetas no recuperan saldo automáticamente. Una venta con reembolso no se puede anular de nuevo.

La base privada requiere las migraciones de FEFO y documentos POS. Aplica `npm run prisma:deploy:privada` y regenera el cliente con `npm run prisma:generate:privada`. El orden de actualización para bases existentes está documentado en [FEFO](docs/FEFO.md).


### Generador de etiquetas

En Almacén, abre **Generador de etiquetas** o elige **Etiqueta de código de barras** desde las acciones de un artículo en Productos y Empaques. Para vender unidades de un envase por separado, usa una ficha con el precio y stock de la unidad. **Generar y guardar código** asigna un código interno Code 128 al producto sin código. El POS lo reconoce a través del campo de código de barras habitual. Los códigos ya guardados se conservan.

La pantalla permite seleccionar varios productos, asociar lote y ubicación existentes, completar datos opcionales del envase y elegir copias y orientación por fila. **Imprimir** abre el diálogo del navegador con las etiquetas preparadas.

**Sucursales y Ubicaciones** concentra la configuración de locales y las bodegas o vitrinas asociadas. Las rutas anteriores `/sucursales` y `/ubicaciones` redirigen a `/sucursales-y-ubicaciones` dentro de cada farmacia. La gestión con FEFO está disponible en Privada.


### Aislamiento y superadministración

Las rutas `/privada` y `/api/privada` usan `DATABASE_URL_PRIVADA`. Las de Asistencial usan `DATABASE_URL_ASISTENCIAL`. Ejecuta `npm run prisma:deploy:asistencial` para instalar la estructura equivalente en Asistencial. La migración conserva sus cuentas, productos y existencias.

Configura `SUPERADMIN_EMAIL` y `SUPERADMIN_RUT` con la identidad autorizada. El correo y el RUT deben coincidir con una cuenta activa con rol Administrador en cada base. Cada acceso valida la contraseña registrada en esa farmacia. Solo esa identidad puede mantener acceso a las dos. El alta y los cambios de identidad rechazan correos o RUT asociados a la otra farmacia. Para duplicados anteriores a este cambio conserva el acceso la cuenta de Privada.

`node scripts/test-pharmacy-isolation.mjs` verifica el acceso, la separación de sesiones y la selección de base con datos ficticios.

### Recetas en el POS

En Farmacia Privada, un usuario con `pos` y **Revisar recetas en el POS** (`recetas_validar`) transcribe las líneas prescritas, selecciona la presentación exacta del catálogo y confirma la revisión del original. En Roles, el Administrador puede otorgar este permiso a los responsables autorizados. El registro guarda fecha, usuario y referencia única al original, sea un código de archivo físico o un identificador digital. Los rechazos conservan referencia y motivo. La revisión se registra localmente. [Buenas prácticas de dispensación del ISP](https://www.ispch.gob.cl/wp-content/uploads/2025/09/RECOMENDACIONES-BUENAS-PRACTICAS-DE-DISPENSACION.pdf#page=9).

El POS puede buscar una receta revisada por número interno y RUT del paciente dentro de la sucursal seleccionada. Se utiliza una receta por tipo exigido en el carrito y todas corresponden al mismo paciente. Las cantidades se registran en presentaciones del catálogo. En el simulador, una receta simple admite parciales con autorización expresa del revisor. Retenida y cheque requieren un único despacho completo. Las vigencias actuales son parámetros del simulador y la validación automática de documentos digitales queda para una integración posterior.

`POST /api/privada/ventas` acepta `recetaIds`. El servidor verifica el alcance, vigencia, tipo, presentación y saldo. Actualiza el saldo y el stock FEFO dentro de la misma transacción y enlaza cada detalle con `recetaId` y `recetaLineaId`. Reintentar la misma venta devuelve el comprobante original. Las anulaciones mantienen el saldo dispensado, de acuerdo con el flujo actual de anulación sin reincorporación física. La migración `202612020001_recetas_por_linea` es aditiva y se aplica en Privada.

`/privada/recetas` permite consultar por número, RUT, nombre, folio o referencia. Muestra las cantidades prescritas y entregadas, el saldo y las ventas asociadas. Las recetas históricas se consultan con sus datos y ventas originales.

### Libro de estupefacientes y psicotrópicos

`/privada/libro-controlados` lleva un saldo simulado por presentación y sucursal. La condición de venta determina la receta del POS. La clasificación legal, revisada con fuente y responsable, determina si el producto entra al libro. En Roles, `controlados` permite consultar y `controlados_firmar` permite clasificar, abrir el libro, registrar correcciones o bajas justificadas y firmar con contraseña. El Administrador puede consultar los saldos anteriores en **Histórico sin sucursal**.

1. Abre **Libro de Controlados → Clasificación legal del catálogo**. Revisa una presentación con receta retenida o cheque y guarda su clasificación con una referencia de prueba. Para probar una retenida sin control legal, selecciona **Sin control legal**.
2. Selecciona la sucursal y abre el libro de la presentación controlada con el conteo físico inicial. Registra una recepción verificada en **Stocks y Lotes** o **Compras**, indicando una guía de ejemplo. Confirma una venta con su receta desde el POS de la misma sucursal. El saldo del libro y el inventario se actualizan en la misma transacción.
3. Elige un período y usa **Consultar**. **Vista previa SCEP simulado** muestra el resumen del período y permite descargar el Excel con sus movimientos bajo la leyenda **Simulación — Sin validez oficial**. El flujo termina con la descarga.

El módulo requiere la migración aditiva `202612040001_libro_controlados_por_sucursal` en Privada. Los medicamentos con receta retenida o cheque que aún estén pendientes de clasificación requieren revisión para operar. Las correcciones concilian el saldo del libro con las existencias registradas. Una baja simulada de destrucción, robo o pérdida requiere lote, cantidad, motivo y referencia de respaldo.

### Reportes exportables

Historial y Reportes incluye **Exportar reportes** en Excel (`exceljs`) y PDF (`jspdf`): ventas, productos vendidos, inventario por lote, stock por categoría y, en Privada, recetas recibidas y libro de controlados. `GET /api/[farmacia]/reportes/[tipo]?formato=xlsx|pdf&desde=AAAA-MM-DD&hasta=AAAA-MM-DD` aplica los permisos de cada reporte; las ventas antiguas sin desglose de IVA se recalculan con la fórmula del POS.

`node scripts/test-recetas.mjs` verifica las reglas de recetas sin base de datos. `node scripts/test-fefo-integration.mjs` comprueba revisión y rechazo, presentación incorrecta, saldo parcial, reintentos y concurrencia en PostgreSQL local.

### Convenios de descuento

`/privada/convenios` (Administrador, permiso operativo `convenios`) administra convenios Isapre, Fonasa, GES o seguros con su porcentaje, y afilia clientes por RUT. En el POS, **Convenio del cliente** busca el RUT (`GET /api/privada/convenios/cliente?rut=`) y fija el descuento sobre el subtotal con IVA; `POST /api/privada/ventas` lo recalcula, rechaza montos distintos y guarda `clienteRut`, `convenioNombre` y `descuentoPorcentaje` en la venta. Es una simulación: no consulta Isapres ni Fonasa reales.

Las tablas `ConvenioDescuento` y `ClienteConvenio` ya existían en la base compartida por una migración `202611110001_convenios_descuento` que nunca se subió; el archivo se reconstruyó con la misma estructura, de modo que esa base la reconoce como aplicada y las nuevas quedan iguales.

### Datos de demostración

```sh
npm run demo:farmacia              # simula y muestra lo que haría
npm run demo:farmacia -- --apply   # aplica en una sola transacción
```

Clasifica la condición de venta de los medicamentos `SIN_CLASIFICAR` según la planilla ISP importada, asigna precios ficticios a los que no tienen, crea bodega y vitrina en «Sucursal demo POS», carga lotes (algunos por vencer y algunos bajo stock mínimo), crea convenios de ejemplo (Isapres, Fonasa tramos A–D, GES con copago 20 % y un seguro) con clientes afiliados ficticios y agrega los permisos nuevos a los roles existentes. La clasificación legal y la apertura del libro se revisan desde el módulo.

## Farmacia Asistencial (CESFAM)

La farmacia asistencial registra **entregas sin costo** a pacientes inscritos en programas de salud. Su menú muestra **Dispensación CESFAM** y su propio **Libro de Controlados**. Las recetas asistenciales se gestionan dentro de **Dispensación**.

El acceso **Dispensación** del navbar abre `/asistencial/dispensacion`. Las rutas anteriores `/asistencial/punto-de-venta` y `/asistencial/pos` redirigen a esa página. El Panel muestra las dispensaciones y unidades entregadas de los últimos 14 días para quienes tienen permiso de dispensación o indicadores.

La receta se registra por medicamento: cantidad prescrita e indicaciones opcionales, separadas de las unidades solicitadas para el retiro. Al confirmar se abre `/asistencial/dispensacion/comprobante/:id`, también disponible desde el historial, para imprimir o descargar el PDF interno. El comprobante muestra el saldo al terminar esa operación, aunque se complete después; en registros antiguos no se infieren cantidades prescritas que nunca se guardaron.

Las ventas asistenciales anteriores siguen disponibles en **Historial y Reportes**, incluyendo búsqueda por número, documentos y exportaciones según los permisos existentes. `GET /api/asistencial/ventas` conserva la consulta y `POST` y `PATCH` responden `405`. Las nuevas entregas se registran con `POST /api/asistencial/dispensaciones`.

| Ruta | Qué hace | Permiso |
| --- | --- | --- |
| `/asistencial/dispensacion` | Busca al paciente, selecciona el programa, registra y consulta recetas, confirma entregas y retoma solicitudes desde la Bandeja de pendientes | `pos` |
| `/asistencial/pacientes` | Alta de pacientes, inscripción y activación de programas; acceso directo a dispensar (`?rut=`) | `pos` |
| `/asistencial/programas` | Programas GES/crónicos con sus medicamentos y cuota mensual por paciente | sesión |
| `/asistencial/remesas` | Recepción de remesas CENABAST por guía de despacho: lote, vencimiento, cantidad y ubicación | `inventario` |

En **Dispensación → Registrar receta**, transcribe el identificador, prescriptor, tipo de tratamiento, día de emisión, última fecha autorizada, cantidades e indicaciones por medicamento. Una receta aguda o de continuidad está vigente desde su emisión hasta el final del día autorizado en Chile. En continuidad, el cambio de mes actualiza lo disponible de la cuota del programa. El saldo de la receta sigue acumulando lo entregado hasta agotarse. La regla anterior de 180 días se usa únicamente al conciliar planillas con el formato histórico que carece de fecha final.

**Solicitado hoy** es lo que se pide para esa atención. **Entregar hoy** es lo que sale del inventario. Si son cantidades distintas, indica el motivo y el próximo paso. Al ingresar cero unidades entregadas se guarda una solicitud sin movimiento de stock. En **Bandeja de pendientes → Retomar** se abre la misma receta con la cantidad pendiente. Al completarla, **Resueltos** muestra quién registró la resolución y cuándo.

Para ensayar, registra una receta de 30 unidades con cuota suficiente. Solicita 30 con stock cero y deja el próximo paso documentado. Tras recibir 20 unidades, retoma la solicitud y entrega 20. El saldo y el pendiente quedan en 10. Si quedan 10 en la receta, intentar registrar 11 se rechaza aunque haya stock. Recibe el saldo y completa las 10 desde la misma receta.

La migración `202612080002_recetas_y_pendientes` conserva las entregas previas y sus comprobantes registrados. Los datos que faltaban en esos comprobantes quedan vacíos. En un entorno que ya usó el formato histórico de pendientes, puedes consultar esos registros desde el historial del paciente.

Las líneas de receta y el seguimiento de entregas parciales toman como referencia estos flujos. [Casos de uso de receta electrónica de MINSAL](https://interoperabilidad.minsal.cl/fhir/ig/snre/0.9.6/casos.html) · [Manual de Farmacia RAYEN](https://www.saludtarapaca.gob.cl/wp-content/uploads/2025/03/Software-RAYEN-Manual-Farmacia.pdf#page=8)

La ficha y la confirmación usan el mismo saldo apto: medicamentos activos, lotes vigentes y unidades fuera de cuarentena. El lote es apto hasta que termina su fecha de vencimiento en Chile. FEFO ordena por el día de vencimiento y desempata por ID de stock. La confirmación revalida el lote y el saldo antes del descuento dentro de una transacción serializable. Reintentar con la misma `claveOperacion`, el mismo operador y los mismos datos devuelve el número original. Una clave que corresponde a otra entrega devuelve `409`.

Una remesa rechaza guías repetidas, lotes con fecha de vencimiento anterior al día de recepción y lotes existentes con otro vencimiento. Remesas, Stocks y Lotes, Dispensación, Cuarentena, alertas y reportes usan el mismo día de rótulo. El lote vence al comenzar el día siguiente en `America/Santiago`.

La migración `202612080001_vencimiento_por_dia` convierte los vencimientos asistenciales en fechas de calendario. Conserva el día UTC de Remesas y el día chileno de las entradas y ajustes históricos de Stocks y Lotes. En un despliegue, aplica `npm run prisma:deploy:asistencial` antes de habilitar la nueva versión.

### Trazabilidad, retiros y controlados en Asistencial

Desde **Stocks y Lotes → Ver detalle → Ver trazabilidad del lote** se llega a las guías, las ubicaciones y los movimientos. La consulta de pacientes y entregas requiere los permisos de inventario, liberación y dispensación. Los movimientos nuevos guardan el actor, la ubicación de origen o destino y una copia del rótulo. El historial conserva los datos que ya estaban registrados y el rótulo queda protegido cuando el lote tiene movimientos o documentos asociados.

- En **Entregas afectadas**, un usuario autorizado puede registrar una corrección por las unidades recuperadas físicamente. El sistema guarda el motivo, conserva la cantidad original y compensa el saldo de la receta, el consumo mensual y el inventario en una transacción. Selecciona reingreso tras comprobar aptitud o cuarentena sanitaria. Los lotes vencidos, retirados o refrigerados requieren cuarentena en este flujo.
- En **Existencias por ubicación**, un usuario autorizado puede trasladar unidades aptas de lotes que se conservan a temperatura ambiente. El movimiento conserva la ubicación de origen y la de destino.
- En **Retiro de Mercado**, registra la referencia y el motivo para el lote exacto. El bloqueo se aplica a todas las ubicaciones y a los nuevos retiros desde Dispensación y Contingencia. **Ver trazabilidad** permite consultar las entregas afectadas con los permisos correspondientes. [Alertas y listado de retiros del ISP](https://www.ispch.cl/pregunta-frecuente/p-299/)
- En **Libro de Controlados**, el perfil autorizado registra la clasificación y su fuente. Para entregar un controlado, registra primero la revisión del documento institucional desde la receta y confirma con **Registrar por el flujo autorizado de controlados**. El Libro de Controlados de la simulación muestra la salida vinculada a esa revisión, los movimientos y el saldo físico por presentación. [Referencia técnica sobre recetas cheque institucionales de MINSAL](https://www.minsal.cl/wp-content/uploads/2026/11/NGT_161-2016-ultima.pdf#page=4)

La migración `202612090001_trazabilidad_y_control` agrega los vínculos para movimientos, retiros y correcciones. La condición de venta sin clasificar y las recetas retenidas o cheque pendientes de clasificación requieren revisión antes de una entrega.

APIs: `GET|POST /api/asistencial/pacientes`, `POST /api/asistencial/pacientes/inscripciones`, `GET|POST /api/asistencial/recetas`, `POST /api/asistencial/dispensaciones`, `POST /api/asistencial/remesas`. La ficha de dispensación muestra la previsión del paciente y el tramo Fonasa cuando corresponde.

```sh
npm run demo:asistencial              # simula
npm run demo:asistencial -- --apply   # arsenal de crónicos, 5 programas, 8 pacientes y una remesa CENABAST
node scripts/test-dispensacion.mjs    # reglas sin base de datos
node scripts/test-dispensacion-integration.mjs    # HTTP y concurrencia en localhost:3000
```

## Cadena de frío (simulación)

En **Almacén → Cadena de frío** se administran los equipos, las temperaturas y los incidentes de Privada y Asistencial. Cada equipo usa una ubicación exclusiva de inventario. En Privada crea y asigna la ubicación desde **Sucursales y Ubicaciones**. En Asistencial se puede crear una bodega al registrar el equipo.

- El permiso `inventario` permite consultar y registrar lecturas. `inventario_configurar` permite registrar equipos y `inventario_liberar` autoriza las decisiones sobre cuarentena. El Administrador configura el rango de cada presentación refrigerada con una referencia de conservación.
- Registra el lote refrigerado en **Añadir stock** o **Compras** en Privada y en **Remesas CENABAST** en Asistencial. Usa una ubicación con equipo compatible. Una lectura ausente o fuera de rango deja las nuevas unidades en cuarentena. En Privada, un traspaso refrigerado requiere lectura en rango.
- Una lectura fuera del rango del equipo abre una excursión y bloquea las unidades refrigeradas de esa ubicación. POS y **Dispensación** calculan el stock disponible descontando esas unidades. Se conservan las cuarentenas anteriores del mismo stock.
- En **Incidentes** la persona autorizada puede mantener la cuarentena, liberar el stock o confirmar la baja con motivo y respaldo. Para liberar, registra antes una lectura del equipo dentro de rango. Una nueva lectura normal no libera las unidades por sí sola.

La migración aditiva `202612040002_cadena_de_frio` se aplica en las dos bases de datos. Para comprobar el alcance del bloqueo, recibe un mismo lote ficticio en dos equipos y registra una excursión solo en uno.

## Abastecimiento y caja (Farmacia Privada)

Flujo completo de compras a devoluciones; las reglas están en `src/lib/validation/abastecimiento.ts` y `src/lib/private/abastecimiento.ts`, y las APIs en `src/app/api/privada/` (todas pasan por `_gestion.ts`: sesión, permiso, validación y errores).

| Sección | Qué hace | Permiso |
| --- | --- | --- |
| Proveedores | Directorio con RUT validado, contacto y estado | `proveedores` |
| Marcas | Laboratorios y marcas; asignación de marca a cada producto (`Medicamento.marcaId`) | `catalogo` |
| Compras | Órdenes en borrador → enviadas → recepción parcial o total. Lo aceptado entra al stock con `receiveFefoTx` (misma recepción verificada de Stocks y Lotes) y lo rechazado queda con su motivo | `compras` |
| Productos Rechazados | Rechazos pendientes por proveedor; se agrupan en una devolución | `compras` |
| Devoluciones a Proveedor | Devolución de rechazos o de stock vencido/retirado (descuenta stock con movimiento `DEVOLUCION_PROVEEDOR`) y cierre con nota de crédito | `compras` |
| Retiro de Mercado | Alerta ISP que marca los lotes como `RETIRADO_ALERTA`: dejan de aparecer en el POS FEFO y pasan a devolverse | `inventario` |
| Caja del Día | Turno por usuario: fondo inicial, ventas en efectivo del turno, ingresos/retiros y arqueo de cierre con sobrante o faltante | `caja` |

Requiere la migración `202611280001_abastecimiento_y_caja` (solo agrega tablas y la columna opcional `marcaId`). `npm run demo:farmacia -- --apply` crea proveedores y marcas de ejemplo. `node scripts/test-abastecimiento.mjs` verifica las reglas sin base de datos.
