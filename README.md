# Sloth Rent a Car — Sitio Web

Landing page bilingüe (ES/EN) para **Sloth Rent a Car**, empresa de alquiler de vehículos en Costa Rica.

## Stack técnico

- **Next.js 16** (App Router, TypeScript, Turbopack)
- **Tailwind CSS v4** (configuración vía CSS, paleta de marca personalizada)
- **Framer Motion** — animaciones y micro-interacciones
- **next-intl v4** — internacionalización ES/EN con rutas `/es` y `/en`

---

## Instalación y desarrollo

```bash
# Instalar dependencias
npm install

# Iniciar servidor de desarrollo
npm run dev
```

Abrir [http://localhost:3000](http://localhost:3000) — redirige automáticamente a `/es`.

### Build de producción

```bash
npm run build
npm run start
```

---

## Configuración

El proyecto **no usa variables de entorno**. Todo se configura en código, en `lib/utils.ts`:

| Constante | Descripción | Valor |
|---|---|---|
| `WHATSAPP_NUMBER` | Número de WhatsApp (sin +) | `50671896080` |
| `USD_CRC_FALLBACK_RATE` | Tipo de cambio ₡/USD de respaldo (solo si la API de Hacienda no responde) | `500` |
| `SANTAFE_AVAILABLE` | Disponibilidad del Santa Fe | `true` |

El tipo de cambio se obtiene de la API de Hacienda a través de `app/api/exchange-rate` (cacheado 1 h).

---

## Disponibilidad en la página

La página pública consulta `/api/availability?from=AAAA-MM-DD&to=AAAA-MM-DD`, que lee las reservas del panel en el momento y responde solo qué modelos están libres (sin datos de clientes). Cuentan como ocupados los días de entrega y devolución, las reservas pendientes y los bloqueos, igual que en el panel. El formulario de reserva no deja continuar ni enviar el WhatsApp si el vehículo no está libre.

---

## Panel privado (`/panel`)

Panel solo para los dueños en `https://slothrentacar.com/panel`, protegido con contraseña: se entra en `/panel/login`, y la opción "Recordarme en este dispositivo" mantiene la sesión 90 días (cookie firmada; cambiar `PANEL_PASSWORD` cierra todas las sesiones). Basic Auth sigue funcionando como respaldo. No cambia nada de la página pública.

Variables de entorno (Vercel → Settings → Environment Variables):

| Variable | Descripción |
|---|---|
| `PANEL_PASSWORD` | Contraseña del panel (obligatoria; sin ella el panel queda bloqueado) |
| `PANEL_USER` | Usuario (opcional, por defecto `admin`) |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Base de datos Upstash Redis donde se guardan las reservas (Vercel → Storage → Upstash Redis las crea solas). También acepta `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`. En desarrollo local, sin estas variables, se guarda en `.data/panel.json`. |
| `RESEND_API_KEY` | Clave de [Resend](https://resend.com) para enviar correos (confirmación de reserva y cotizaciones). Opcional: sin ella, salen por la cuenta de Google conectada en Finanzas (ver `docs/google-sheets.md`). |
| `EMAIL_FROM` | Remitente, p. ej. `Sloth Rent a Car <reservas@slothrentacar.com>` (el dominio debe estar verificado en Resend). |
| `EMAIL_REPLY_TO` | Opcional: correo donde llegan las respuestas de los clientes. |
| `EMAIL_BCC` | Opcional: correo(s) de los dueños, separados por coma, que reciben copia de cada confirmación. |
| `BLOB_STORE_ID` / `BLOB_READ_WRITE_TOKEN` | Los agrega Vercel al conectar un **Blob privado** al proyecto. Ahí se guardan las fotos de cédula, licencia y comprobante del formulario de registro (se borran 30 días después de la devolución). |
| `SITE_URL` | Opcional: dirección pública del sitio para el logo de los correos (por defecto, la de producción en Vercel). |
| `GOOGLE_SHEETS_WEBHOOK_URL` / `GOOGLE_SHEETS_SECRET` | Opcional: conecta Finanzas con una hoja de Google Sheets (ver `docs/google-sheets.md`). |
| `MCP_SECRET` | Clave secreta (mínimo 16 caracteres) del conector para la app de Claude (`/api/mcp`). |

### Conector para la app de Claude (`/api/mcp`)

Servidor MCP remoto, solo lectura, para preguntar desde la app de Claude (web o celular) por disponibilidad, reservas, entregas e ingresos. En Claude: **Personalizar → Conectores → Agregar → Conector personalizado**, URL `https://<dominio>/api/mcp`, inicio de sesión **API key** enviada en el encabezado `Authorization` como `Bearer <MCP_SECRET>`. Herramientas: `consultar_disponibilidad`, `listar_reservas`, `resumen_periodo`, `hoy`.

Secciones:

- **Resumen de hoy**: vehículos disponibles y ocupados hoy, entregas y devoluciones de los próximos 7 días.
- **Calendario**: mes completo, una fila por vehículo; verde = confirmada, amarillo = pendiente, gris = bloqueado (taller / uso propio). Clic en un día libre para reservar, clic en una reserva para editarla.
- **Por vehículo**: calendario mensual de un vehículo (cómodo en el celular) y búsqueda por rango de fechas de qué vehículos están libres.
- **Reservas**: lista con búsqueda (cliente, teléfono, vehículo), fechas, entrega, total, adelanto y estado. Al guardar una reserva con correo del huésped se le puede enviar la confirmación (ES/EN) automáticamente.
- **Cotizar**: arma la cotización (vehículo, fechas, deducible cero, entrega, descuento), descarga el PDF con marca, lo envía por correo o resume por WhatsApp, y la convierte en reserva.
- **Estadísticas**: por semana, mes o año: cantidad de alquileres, días alquilados, ocupación, ingresos y detalle por vehículo; en vista anual, ingresos por mes.
- **Avisos** (campana): historial de los últimos 100 avisos y notificaciones al celular o computadora cuando llega un formulario, se registra, cambia o borra un gasto o ingreso, se crea, confirma, cambia o cancela una reserva, o se cierra un mes, desde el panel, la página o Claude. Cada dispositivo las activa con "Activar avisos"; en iPhone hay que agregar antes el panel a la pantalla de inicio. No requiere variables: las claves se crean solas en Redis. Salir del panel o cambiar `PANEL_PASSWORD` las apaga en ese dispositivo.
- **Finanzas**: las rentas de las reservas confirmadas entran solas a la caja, completas, el día del retiro (`buildLedger` en `lib/panel/finance.ts`); los otros ingresos y los gastos se agregan a mano. Saldo de caja, gastos por socio (Manuel, Carlos, Diego, MDC Capital), cerrar mes, exportar solo gastos o solo ingresos (PDF, CSV, Google Sheets), reporte mensual con estadísticas y corte de varios meses o años.

---

## Estructura del proyecto

```
slothrentacar/
├── app/
│   ├── layout.tsx              # Root layout (fuentes, html lang dinámico)
│   ├── globals.css             # Tailwind v4 + paleta de marca
│   ├── sitemap.ts              # Sitemap generado automáticamente
│   ├── robots.ts               # robots.txt
│   └── [locale]/
│       ├── layout.tsx          # Layout de locale (providers, Navbar, Footer)
│       ├── page.tsx            # Home page
│       ├── not-found.tsx       # 404 branded
│       └── vehicles/[slug]/
│           └── page.tsx        # Detalle de vehículo
├── components/
│   ├── Navbar.tsx              # Navbar fija con menú móvil
│   ├── LanguageSwitcher.tsx    # Botón ES/EN
│   ├── Hero.tsx                # Hero full-viewport con animaciones
│   ├── TrustBar.tsx            # 4 puntos de confianza
│   ├── FleetGrid.tsx           # Grilla de flota con filtros
│   ├── FleetCard.tsx           # Tarjeta de vehículo con hover
│   ├── VehicleImage.tsx        # Imagen con fallback de gradiente
│   ├── VehicleGallery.tsx      # Galería de 3 fotos con thumbnails
│   ├── VehicleBooking.tsx      # Precio + botón reserva (cliente)
│   ├── HowItWorks.tsx          # 4 pasos visuales
│   ├── Destinations.tsx        # 3 destinos con recomendación de vehículo
│   ├── Testimonials.tsx        # Reseñas (placeholder → Google Reviews)
│   ├── FAQ.tsx                 # Acordeón animado
│   ├── ReservationModal.tsx    # Modal 2 pasos + calculadora de precio
│   ├── Footer.tsx              # Footer completo
│   ├── WhatsAppButton.tsx      # Botón flotante animado
│   └── SchemaOrg.tsx           # JSON-LD LocalBusiness
├── i18n/
│   ├── routing.ts              # Locales: ['es', 'en'], default: 'es'
│   ├── request.ts              # Config server-side de next-intl
│   └── navigation.ts           # Link/useRouter con locale
├── lib/
│   ├── fleet.ts                # Flota completa + textos editoriales por vehículo
│   └── utils.ts                # Formateo de precios, WhatsApp URL builder
├── messages/
│   ├── es.json                 # Traducciones en español
│   └── en.json                 # Traducciones en inglés
├── public/
│   └── images/                 # Imágenes por vehículo (ver README dentro)
└── proxy.ts                    # Proxy para locale routing (reemplaza middleware)
```
---

## Paleta de colores

| Token | Hex | Uso |
|---|---|---|
| `forest` | `#1B4332` | Fondos oscuros, textos de marca |
| `forest-dark` | `#0f2a1f` | Hero, footer |
| `sand` | `#F5E6C8` | Trust bar, fondos cálidos |
| `cream` | `#FAFAF7` | Fondo general de la app |
| `amber` | `#D4A017` | CTAs, acentos, precios destacados |
