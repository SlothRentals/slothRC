# Sloth Rent a Car

Sitio bilingüe (Next.js 16, Tailwind 4, next-intl) y panel privado de reservas. `main` se publica solo en Vercel (`sloth-rc`). Variables de entorno y secciones del panel: `README.md`.

## Dónde está cada cosa
- Flota y precios: `lib/fleet.ts` (pública), `lib/panel/fleet.ts` (agrega Vitara Tami; el cliente siempre ve "Suzuki Vitara").
- Panel: `components/panel/AdminPanel.tsx`; finanzas en `FinanceTab.tsx`; API en `app/panel/api/`.
- PDF de cotización: `lib/panel/quotePdf.ts`. PDF de finanzas: `lib/panel/financePdf.ts`. Correos: `lib/panel/email.ts`.
- Conector de Claude (MCP): `app/api/mcp/route.ts`. Formulario del huésped: `app/registro/`, `components/registro/GuestForm.tsx`.
- Avisos al celular (campana y push): textos y envío en `lib/panel/notify.ts`, `public/panel-sw.js`, `components/panel/NoticesSheet.tsx`. Todo lo que guarde datos del negocio debe llamar a `notify()`.
- Disponibilidad pública: `app/api/availability/route.ts`, `lib/useAvailability.ts`.

## Cotización en PDF, sin panel ni navegador
`node scripts/cotizar.mjs datos.json salida.pdf` (opciones al inicio del archivo; requiere `npm ci`). No rehacer el diseño a mano.

## Reglas
- No tocar la página pública salvo que se pida.
- El panel se usa en el celular: diseñar primero para celular.
- Sin emojis en el panel ni en el formulario: usar `PanelIcons.tsx`.
- Los días de alquiler son periodos de 24 horas: del 1 al 12 son 11 días.
- Cargos en dólares: convertir a colones con el tipo de cambio del día.
- Nunca poner el número de SINPE ni pedir el adelanto en una cotización.

## Antes de subir cambios
`npx tsc --noEmit`, `npx eslint <archivos>` y `npm run build`.
