# Pendientes

Lo que necesita Máximo para terminar la etapa 1 y publicar el catálogo (etapa 4). Está en orden. Las etapas 2 y 3 todavía no se hicieron.

No pegues acá claves, contraseñas, correos ni precios reales: este repositorio es público.

## 1. Preparar la computadora

Instalá [Node 24](https://nodejs.org) y [Git](https://git-scm.com). Después, en la carpeta del proyecto:

```
npm install
git config core.hooksPath .githooks
```

La segunda línea hace que cada commit busque claves antes de guardarse. Para `npm run local` y `npm run intrusos` también hace falta [PostgREST](https://github.com/PostgREST/postgrest/releases): poné la ruta del programa en la variable `POSTGREST`.

## 2. Crear el proyecto de Supabase

- [x] Creado el 23/12/2026: plan gratis, región Virginia (us-east-1). Guardá la contraseña de la base en un lugar seguro.

**Antes de crear usuarios**, en Authentication > Sign In / Providers:

- [x] "Allow new users to sign up" está desactivado.
- [x] "Allow anonymous sign-ins" está desactivado.
- [ ] Subir el largo mínimo de la contraseña a 14.

## 3. Correr el SQL

Ya se corrieron el 23/12/2026. No hay que repetirlos:

- [x] `supabase/01_esquema.sql`. Si algo quedó abierto, falla solo y no crea nada.
- [x] `supabase/02_fotos.sql`.
- [x] `supabase/04_unidad_y_descuento.sql`: venta por unidad y 10% de descuento.
- [x] `supabase/05_colores_para_todos.sql`: una sola lista de colores.

El panel de seguridad de Supabase muestra dos avisos esperados. La vista `catalogo` corre con los permisos de su dueño porque es lo único público y no trae precios. Las funciones las puede llamar cualquiera con sesión, pero todas controlan primero que sea administrador.

No corras nada de la carpeta `local/`: es para las pruebas.

## 4. Crear las cuentas

En Authentication > Users > Add user, con "Auto Confirm User" marcado:

- [x] Tres cuentas: negocio, Máximo y papá. Contraseñas largas y distintas.
- [x] Una cuarta cuenta de prueba, la "ajena". Se borra en el paso 6.
- [x] Las tres cuentas están en la lista de administradores.

## 5. Conectar la página

- [x] Copiar `.env.example` como `.env.local` y poner la dirección del proyecto y la clave **pública** (`sb_publishable_...` o `anon`). Nunca la `service_role` ni `sb_secret_...`.
- [ ] En GitHub, Settings > Secrets and variables > Actions > Variables, crear `VITE_SUPABASE_URL` y `VITE_SUPABASE_KEY` con esos mismos datos.

## 6. Pruebas de intruso contra la base real

Las pruebas pasaron contra una base local. Contra la base real, el 23/12/2026, se probó sin sesión y con el usuario ajeno: 178 intentos, ninguno pasó, y el registro está cerrado. Falta la sesión vencida. No publiques sin esto.

- [ ] En `.env.local`, completar `INTRUSO_CORREO` e `INTRUSO_CLAVE` con la cuenta ajena.
- [ ] Para la sesión vencida: `npx vite`, abrir `/Mundo-lana/sistema/`, entrar con tu cuenta, abrir la consola del navegador (F12) y copiar `JSON.parse(localStorage.ml_sesion).acceso` en `INTRUSO_VENCIDO`. Esperar una hora.
- [ ] `npm run intrusos -- real`. Tiene que terminar en "TODO FRENADO".
- [ ] En Ajustes, entrar desde el celular y cerrar esa sesión desde la computadora: el celular tiene que quedar afuera. Es lo único que depende de un permiso interno de Supabase que no se puede probar en local.
- [ ] Borrar la cuenta ajena y vaciar los tres datos `INTRUSO_`.

## 7. Publicar

- [ ] Dar el sí para pasar `sistema-nuevo` a `main`.
- [ ] En GitHub, Settings > Pages > Source: "GitHub Actions".
- [ ] En Actions, correr "Publicar" a mano. No se publica solo.

Se publican las dos partes juntas: el catálogo en `/Mundo-lana/` y el sistema en `/Mundo-lana/sistema/`. Todo lo que esté cargado en Productos se ve en el catálogo en el momento, sin precio. Conviene borrar antes los productos de prueba.

Para el catálogo no hay que correr ningún SQL nuevo.

## 8. Cargar los datos

- [ ] Revisar la lista de colores y cargar los productos: gramos y precio.
- [ ] En Ajustes, importar `Historial de ventas Mundo Lana.xlsx`. Antes de confirmar tiene que decir **1.547 ventas**. Si dice otra cosa, muestra qué filas no entendió. Se probó con un Excel inventado de 1.547 filas; el real no lo tuve.
- [ ] Bajar la primera copia completa y guardarla también en un pendrive.
- [ ] Activar la verificación en dos pasos en las tres cuentas.

## 9. Probar en la notebook del negocio

- [ ] Abrir `/Mundo-lana/sistema/` en Chrome o Edge e instalarla (ícono en la barra de direcciones).
- [ ] Vender tres hilados con dos medios de pago en menos de 20 segundos.
- [ ] Cortar el wifi, cerrar, abrir, vender y volver a conectar: la venta tiene que subir una sola vez.
- [ ] Ver que abra en menos de 2 segundos.

## 10. Revisar el catálogo

- [ ] Sacar fotos de los hilados y cargarlas en Productos. Sin foto se ve un ovillo dibujado.
- [ ] Escribir una descripción corta de cada uno y marcar las novedades.
- [ ] Abrirlo en un celular, elegir un color y tocar "Consultar por WhatsApp": tiene que abrir el chat del negocio.
- [ ] Mandarse la dirección por WhatsApp y ver que aparezca la vista previa con la imagen.

## Preguntas

1. ¿La clase guardada por una falta vence? Hoy no vence.
2. La imagen de Lampi, para cuando se use.
3. Los talleres: nombres, días y horarios. Hoy el catálogo solo dice que hay talleres y ofrece preguntar por WhatsApp. La lista se suma con la etapa 3, que es donde se cargan.

## Respondido por Máximo el 23/12/2026

- Venden también por unidad: agujas, limpiapipas y mercería.
- 10% de descuento si paga **todo** en efectivo o transferencia, o entre esos dos. Si una parte va con QR o tarjeta, no hay descuento. Lo que se cobra se redondea a los $100 más cercanos.
- Vale para casi todo: en cada producto se puede marcar que no lleva descuento, y en cada venta se puede sacar.
- Todos los productos tienen todos los colores: hay una sola lista, en Productos. Lo que no lleva color, como las agujas, se marca en el producto.
- La notebook tiene Windows 10 (MiniOS) y 4 GB de memoria. Hace falta Chrome o Edge 103 o más nuevo.

## Para tener en cuenta

- **Pausa de Supabase.** El plan gratis se pausa tras una semana sin uso. Antes de las vacaciones, bajá una copia. Para reactivarlo: entrar a supabase.com, abrir el proyecto y tocar "Restore project". Los datos siguen ahí.
- **Celular perdido.** Ajustes > Dispositivos > Cerrar sesión, y después cambiar la contraseña de esa cuenta. Lo que quedó guardado en el aparato (productos, precios, ventas de hoy y salidas del mes) se borra cuando se conecte. Si nunca se conecta, sigue ahí: por eso conviene que tenga bloqueo de pantalla.
- **La copia completa no se restaura con un botón.** Tiene todo, pero volver a cargarla hoy es un trabajo a mano.
- **Claves.** Si alguna vez se sube una por error, borrarla no alcanza: hay que generar otra en Supabase.
