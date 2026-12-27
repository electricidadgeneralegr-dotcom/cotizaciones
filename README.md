# Cotizaciones EGR

App de proyectos y cotizaciones de Electricidad General Rodríguez.

- `docs/`: la app, publicada con GitHub Pages. No necesita compilarse.
- `supabase/migrations/`: la base de datos. Cada archivo se ejecuta una sola vez y en orden, en el editor SQL de Supabase.
- `pruebas/probar.sh`: prueba completa en local, con datos ficticios.

Este repositorio es público: no debe llevar precios, márgenes, datos de clientes ni claves secretas.
Al cambiar algo en `docs/`, sube el número de `VERSION` en `docs/sw.js`.
