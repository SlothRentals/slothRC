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

## Panel privado (`/panel`)

Panel de uso interno en `https://slothrentacar.com/panel`, protegido con usuario y contraseña (HTTP Basic Auth).

Configurar en el hosting (Vercel → Settings → Environment Variables):

| Variable | Descripción |
|---|---|
| `PANEL_PASSWORD` | Contraseña del panel (obligatoria; sin ella el panel queda bloqueado) |
| `PANEL_USER` | Usuario (opcional, por defecto `admin`) |

Secciones:

- **Cotizar**: elige vehículo y días, calcula total y adelanto del 50%, opción de deducible cero, y genera el texto de cotización en español e inglés listo para copiar.
- **Clientes**: registro de clientes/reservas con estado, fechas y notas, botón directo a WhatsApp. Se guarda en el navegador (localStorage); usar Exportar/Importar para respaldar o pasar a otro dispositivo.
- **Respuestas**: respuestas rápidas ES/EN (primer contacto, requisitos, sin tarjeta, 7 pasajeros, etc.).
- **Flota**: precios y datos de cada vehículo (tomados de `lib/fleet.ts`).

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
