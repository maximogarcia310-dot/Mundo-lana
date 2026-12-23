# Mundo Lana

Sistema de gestión y catálogo de Mundo Lana, tienda de hilados de Villa Carlos Paz, Córdoba.

- `CLAUDE.md`: qué hay que construir, las reglas y las etapas.
- `PENDIENTES.md`: lo que falta hacer a mano para ponerlo en marcha.
- `docs/demo.html`: demo de todas las pantallas, con datos de ejemplo.

Este repositorio es público. No subir ventas, datos de clientes ni claves.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run local` | Levanta el sistema en esta computadora, con datos inventados |
| `npm run pruebas` | Precio, pagos, turno, Excel, subida sin duplicados, sesiones |
| `npm run intrusos` | Intenta robar y romper datos por la API. Con `-- real`, contra Supabase |
| `npm run navegador` | Prueba el sistema y el catálogo compilados en Edge o Chrome, también sin internet |
| `npm run claves` | Busca claves y datos reales en los archivos |
| `npm run build` | Compila la página en `dist/` |

## Direcciones

- `/Mundo-lana/`: el catálogo público (`index.html`).
- `/Mundo-lana/sistema/`: el sistema, con usuario y contraseña (`sistema/index.html`).

Son dos páginas separadas: quien visita el catálogo no baja nada del sistema.

## Carpetas

- `supabase/`: el SQL que se corre en Supabase. Toda la seguridad está en `01_esquema.sql`.
- `src/dominio/`: las reglas del negocio, sin pantalla ni base.
- `src/datos/`: conexión, guardado en el dispositivo, subida, Excel y copia.
- `src/ui/`: las pantallas del sistema.
- `src/catalogo/`: el catálogo público. Lee solo la vista `catalogo`, sin precios.
- `local/`: un Supabase de mentira para probar. No se publica.
- `pruebas/`: las pruebas.
