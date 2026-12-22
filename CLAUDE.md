# Mundo Lana: sistema de gestión y catálogo

Instrucciones para Claude Code. Leé todo antes de empezar. La referencia visual y de comportamiento es `docs/demo.html` (abrila en el navegador): muestra todas las pantallas ya aprobadas. Los datos de la demo son inventados. **No copies su código**: es una maqueta de una sola página, sin base de datos.

Si este archivo y la demo se contradicen, vale este archivo.

## 1. El negocio

- Tienda familiar de hilados en Maipú 98, Villa Carlos Paz, Córdoba. La atienden Máximo García y sus padres.
- Horario: lunes a viernes de 9 a 13 y de 17 a 20. Sábados de 10 a 13.
- WhatsApp: 5493541583422. Instagram: `@mundolanahilados`.
- Hacen envíos a todo el país y dan talleres.
- No venden piola: decir siempre "hilo de algodón".
- Presupuesto muy chico: usar servicios gratuitos mientras alcancen.
- Máximo sabe programar y maneja APIs. Explicale las decisiones en español, corto y claro.

## 2. Qué se construye

Una sola web instalable en el celular y en la computadora, con dos partes:

1. **Catálogo público**, sin usuario. Lo usa sobre todo gente mayor: letra y botones grandes, pocas cosas por pantalla, sin menús escondidos.
2. **Sistema**, con usuario y contraseña. Tres cuentas de administrador con los mismos permisos: negocio, Máximo y su papá. No hay más roles ni registro público.

## 3. Reglas que no se rompen

1. **El repositorio es público.** Nunca subir claves, contraseñas, ventas reales, clientes, teléfonos de alumnas ni copias de la base. Tampoco como artefacto o registro de GitHub Actions. Los `.xlsx`, `.csv` y `.env` están en `.gitignore`.
   **Los movimientos del negocio son privados.** Máximo pidió expresamente que nadie de afuera pueda verlos. Antes de cada subida, revisar que no haya claves ni datos reales. Antes de publicar, probar sin sesión y con un usuario ajeno que la API no devuelva ventas, salidas, precios, clientes ni alumnas, y que el registro de usuarios nuevos esté desactivado en Supabase.
2. **La clave `service_role` de Supabase nunca va en el navegador ni en el repositorio.** En el cliente solo va la clave pública, y la seguridad la dan las reglas RLS.
3. **El catálogo no muestra precios ni dice "agotado".** Tampoco los tiene que devolver la API a un visitante sin sesión.
4. **No inventar datos del negocio.** Si falta algo, usar datos de ejemplo bien marcados y anotarlo en `PENDIENTES.md`.
5. **Todo lo que se carga se puede eliminar**, con un botón "Deshacer" durante unos segundos. Usar borrado lógico (`eliminado_en`).
6. **Una venta guardada no cambia** si después cambia el precio o se elimina el producto: cada renglón guarda nombre, precio y gramos del momento.
7. Textos en español argentino, con voseo.
8. Trabajar en ramas y con commits chicos en español. No publicar nada en `main` sin el sí de Máximo.
9. No contratar ni activar nada pago sin preguntar.

### Seguridad: lo más importante del proyecto

Nadie de afuera puede ver los movimientos del negocio. Si una función choca con esto, gana la seguridad. La etapa 1 no está terminada hasta que todo esto se cumpla y tenga pruebas automáticas.

- **Todo cerrado por defecto.** RLS activado en cada tabla, sin permisos para visitantes. Solo se abre la vista del catálogo.
- **Lista de administradores.** Una tabla `administradores` con los tres usuarios. Cada regla RLS exige estar en esa lista: no alcanza con haber iniciado sesión.
- **Registro cerrado.** Desactivar en Supabase el alta de usuarios nuevos y el ingreso anónimo. Las tres cuentas se crean a mano, con contraseñas largas y distintas. Ofrecer verificación en dos pasos.
- **Los archivos también.** Las fotos del catálogo son públicas. Cualquier otro archivo va en un depósito privado.
- **Pruebas de intruso**, contra la API y no solo contra la pantalla: sin sesión, con un usuario que no está en la lista y con una sesión vencida. En los tres casos, leer, crear, editar o borrar ventas, salidas, precios, reservas, encargos o alumnas tiene que fallar o devolver vacío. Incluir vistas y funciones.
- **En la notebook.** Los datos guardados para trabajar sin internet se borran al cerrar sesión, después de subir lo pendiente. Guardar ahí solo lo necesario. Poder cerrar la sesión de un dispositivo perdido.
- **Claves.** Antes de cada commit, buscar claves en los archivos. Si alguna se sube por error, avisarle a Máximo y reemplazarla: borrarla del repositorio no alcanza.
- **Nada de datos reales** en pruebas, capturas, registros, errores ni servicios de terceros. Tampoco en las direcciones de las páginas.
- Al cerrar cada etapa, repetir las pruebas de intruso y mostrarle a Máximo el resultado.

## 4. Tecnología

Propuesta. Si encontrás algo mejor, explicalo antes de cambiarlo.

- **Cliente:** Vite, TypeScript y Preact, sin librerías pesadas de componentes ni de gráficos. Las tortas y las barras se hacen con SVG y CSS.
- **Datos:** Supabase (Postgres, Auth y Storage), en plan gratis.
- **Guardado local:** IndexedDB (por ejemplo, con Dexie).
- **Instalable:** PWA con service worker.
- **Publicación:** archivos estáticos en GitHub Pages, que ya se usa y es gratis. El sitio vive en la subcarpeta `/Mundo-lana/`: configurar `base` y las rutas para eso.

Límites del plan gratis de Supabase para tener en cuenta: 500 MB de base, 1 GB de archivos, se pausa tras una semana sin uso y no hace copias de seguridad. Por eso:

- Achicar las fotos en el navegador antes de subirlas (WebP, hasta 1200 px y unos 150 KB).
- Botón "Bajar copia completa" desde la etapa 1, con un recordatorio semanal en pantalla. La copia queda en la computadora del negocio, nunca en el repositorio.
- Prever la pausa por vacaciones y avisarle a Máximo cómo reactivarlo.

### Rapidez y uso sin internet

La computadora del negocio es una notebook vieja y puede haber cuatro personas esperando.

- Productos y precios se guardan en la notebook. El buscador responde sin ir a internet.
- La venta se guarda primero en la notebook, al instante, y se sube después. El id es un UUID creado en el cliente y la subida es idempotente: reintentar nunca duplica.
- Mostrar un aviso chico si quedaron ventas sin subir, y no dejar cerrar sesión sin avisar.
- Si dos dispositivos editan el mismo producto, gana el último cambio. Las ventas no se pisan.
- Objetivo: abrir en menos de 2 segundos con la PWA ya instalada, y menos de 100 KB de JavaScript comprimido en la pantalla de venta.
- Nueva venta tiene que entrar completa, sin bajar, en una pantalla de 1366 × 768.

## 5. Datos

Montos en pesos enteros. Gramos enteros. Fechas con zona `America/Argentina/Cordoba`.

| Tabla | Campos principales |
|---|---|
| `productos` | id, nombre, descripcion, foto, novedad, eliminado_en |
| `presentaciones` | id, producto_id, tipo (`ovillo`, `madeja`, `peso`), gramos, precio_kilo |
| `colores` | id, producto_id, nombre, hex, foto |
| `ventas` | id, fecha_hora, fecha, turno (`mañana`, `tarde`, `sin_anotar`), total, origen (`sistema`, `excel`), usuario_id, eliminado_en |
| `venta_renglones` | id, venta_id, producto_id, producto_nombre, tipo, color, cantidad, gramos, precio_kilo, importe |
| `venta_pagos` | id, venta_id, medio (`efectivo`, `transferencia`, `qr`, `debito`, `credito`), monto |
| `salidas` | id, fecha, tipo, monto, medio, detalle, eliminado_en |
| `reservas` | id, nombre, whatsapp, detalle, fecha, vence, estado, eliminado_en |
| `encargos` | id, nombre, whatsapp, detalle, fecha, estado, eliminado_en |
| `talleres` | id, nombre, dia_horario, clases_por_mes (5 por defecto), eliminado_en |
| `alumnas` | id, taller_id, nombre, telefono, forma_pago (`mes`, `clase`), eliminado_en |
| `taller_pagos` | id, alumna_id, fecha, clases_compradas, monto, pagado |
| `asistencias` | id, alumna_id, fecha, vino |
| `fotos_redes`, `propuestas` | se definen en la etapa 5 |

- `precio_kilo` va en una tabla que el visitante sin sesión no puede leer. El catálogo público lee una vista con nombre, descripción, fotos, colores y novedad.
- RLS activado en todas las tablas. Escribir pruebas que confirmen que sin sesión no se leen ventas, precios ni personas.
- Dejar previsto el stock por color, apagado y sin pantalla.

### Precio

`importe = redondear(cantidad × gramos × precio_kilo / 1000)`. Por peso, `gramos` es lo que escribe el usuario y cantidad es 1.

Ejemplo para las pruebas: 1 madeja de 150 g a $40.000 el kilo = $6.000. Es un precio de ejemplo: los precios reales no van al repositorio.

Ovillo y madeja del mismo hilado tienen cada uno su precio por kilo. Pesos conocidos: hilo de algodón, ovillo 100 g y madeja 150 g; piuma, madeja 100 g; cashmere de bebé, ovillo 50 g; artesanía, ovillo 25 g. Estopa, totora y cordones se venden solo por peso.

## 6. Pantallas

**Inicio.** Total de hoy, mañana y tarde, salidas, lo que queda, medios de pago y ventas del día. Arriba, un aviso rojo solo si hay reservas vencidas.

**Nueva venta.** A la izquierda "Qué se lleva" y a la derecha "Cómo pagó". Buscador sin acentos ni mayúsculas, con los más vendidos a la vista (son 40 a 50 hilados). Se toca el hilado, la presentación (si hay más de una) y el color: queda anotado solo, sin botón "agregar". Se cambia la cantidad con más y menos. Una venta puede tener muchos hilados y más de un medio de pago; no se guarda si los pagos no suman el total. El turno sale de la hora: antes de las 14 es mañana. Después de guardar, queda lista para la venta siguiente.

**Salidas.** Tipo, monto, medio y detalle opcional. Tipos: proveedores, alquiler, expensas, Epec, agua, municipalidad, monotributo, contadora, envíos y otros. Las compras de lana van como proveedores. Los gastos arrancan de cero.

**Reservas.** Sin cargo, por 15 días. Qué reserva es **texto libre**. Nombre obligatorio y WhatsApp opcional. Avisa solo cuando ya venció, no antes. Botones: escribir por WhatsApp (abre `wa.me` con el mensaje armado, no lo envía), pasar a venta (muestra el texto mientras se carga y borra la reserva al guardar) y eliminar.

**Encargos.** Qué busca, nombre y WhatsApp opcional. "Llegó, avisar" arma el mensaje. Muestra lo más pedido.

**Productos.** Alta y edición con nombre, foto, presentaciones, gramos, precio por kilo, colores y novedad. Muestra el precio calculado al escribir.

**Estadísticas.** Hoy, semana o mes. Simple, con tortas: hilados más vendidos (al tocar uno, su detalle de ovillo contra madeja y colores), colores, y ovillo, madeja o peso. Además: ventas por hora, días que más venden, mañana o tarde, ventas día por día y comparación con el mes anterior a la misma altura. Sin "hilados quietos". Botón para bajar a Excel.

**Talleres.** Planilla por taller: asistencia, clases que quedan y pagos. Quien paga el mes compra 5 clases; si falta, la clase se le guarda. Quien paga por clase suma deuda cada vez que viene. Se suman y eliminan alumnas y talleres.

**Redes.** Fotos, propuestas de videos de Lampi (aprobar, rechazar, pedir cambios), publicación programada opcional y análisis mensual con qué funcionó, qué no, recomendaciones e ideas. Es la última etapa.

**Catálogo.** Novedades, buscador, hilados con foto grande, colores con nombre, talleres, dirección y horarios. "Consultar por WhatsApp" abre el chat con el hilado, el color y "(Vengo de la web)". Rescatar de la web anterior: etiquetas para compartir, datos `LocalBusiness` y favicon (rama `claude/loving-dirac-cmlfns`).

## 7. Historial del Excel

Máximo tiene el archivo `Historial de ventas Mundo Lana.xlsx`. **No va al repositorio.** Hacer una pantalla de importación dentro del sistema, con sesión iniciada.

- Hoja `Ventas`: Fecha, Turno, Efectivo, Transferencia, QR, Débito, Crédito, Total y más columnas que se ignoran. Una fila es una venta.
- Entran con `origen = excel`, sin renglones y sin hora. "Sin anotar" va como `sin_anotar`.
- Control: 1.547 ventas. Mostrar la cantidad y el total antes de confirmar, y no dejar importar dos veces.
- Cuentan para totales, días y medios de pago. No cuentan para hilados, colores ni horas: aclararlo en pantalla.
- La comparación con el año anterior recién puede aparecer en julio de 2027. Ocultarla hasta que haya datos.

## 8. Aspecto

- Violeta `#5B2F91`, violeta oscuro `#351B57`, lila `#E9DDF7`, fondo `#F7F3FB`, texto `#2A1A3C`. Verde `#17713F` para WhatsApp y rojo `#A32638` para vencido o eliminar.
- Títulos en Gabarito y texto en Figtree, servidas desde el propio sitio.
- Texto de 17 px o más, botones de 44 px de alto o más, contraste suficiente, foco visible y uso completo con teclado.
- Lampi es una ovejita violeta. No dibujarla: Máximo pasa la imagen.

## 9. Etapas

Terminá una etapa, mostrásela a Máximo y esperá su visto bueno antes de seguir.

1. **Base y plata.** Esquema SQL con RLS, ingreso, productos, ventas, salidas, Inicio, uso sin internet, copia completa e importación del Excel.
   Está lista cuando: se carga una venta de tres hilados con dos medios de pago en menos de 20 segundos; se puede vender con internet cortado y al volver se sube una sola vez; el historial importado da 1.547 ventas; y Máximo la probó en la notebook del negocio.
2. **Estadísticas** y bajada a Excel.
3. **Reservas, encargos y talleres.**
4. **Catálogo público.** La web anterior se borró el 22/12/2026 a pedido de Máximo, así que hoy la dirección pública no muestra nada.
5. **Redes.** Instagram con su API directa (cuenta profesional, sin revisión de Meta para la cuenta propia). TikTok, al principio, como borrador que Máximo termina de publicar. Las claves van en funciones del servidor. Calcular el costo de la API de Claude y preguntarle antes de activarla.

### Cómo empezar

1. Armá el proyecto, el esquema SQL y la etapa 1 contra datos locales de ejemplo. No hace falta la cuenta de Supabase para avanzar.
2. Dejá en `PENDIENTES.md`, en orden, lo que tiene que hacer Máximo: crear el proyecto de Supabase, correr el SQL, crear las tres cuentas y poner la URL y la clave pública.
3. Escribí pruebas para el precio, el pago dividido, el turno, la subida sin duplicados, el vencimiento de reservas y las clases de taller.

## 10. Falta definir

- Lista real de hilados, con colores, pesos y precios por kilo.
- Si se venden también agujas, kits u otros productos por unidad.
- Si hay descuento o recargo según el medio de pago.
- Si la clase guardada por una falta vence.
- Qué Windows y cuánta memoria tiene la notebook.
