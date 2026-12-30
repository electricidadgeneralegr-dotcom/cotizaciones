# Cotizaciones EGR

App de proyectos y cotizaciones de Electricidad General Rodríguez.

- `docs/`: la app, publicada con GitHub Pages. No necesita compilarse.
- `supabase/migrations/`: la base de datos. Cada archivo se ejecuta una sola vez y en orden, en el editor SQL de Supabase.
- `docs/js/documento.js`: arma el PDF y el Word. Con la casilla «Solo el total» salen las partidas sin precios; sin ella, el archivo lleva «con precios» en el nombre.
- `supabase/functions/invitar/`: función que crea los enlaces de invitación. Se publica en Edge Functions, con «Verify JWT» apagado porque ella misma comprueba quién llama.
- `pruebas/probar.sh`: prueba completa en local, con datos ficticios.

Este repositorio es público: no debe llevar precios, márgenes, datos de clientes ni claves secretas. Los datos del membrete están en la tabla `empresa`.
Al cambiar algo en `docs/`, sube el número de `VERSION` en `docs/sw.js`.
