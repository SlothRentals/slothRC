import type { MetadataRoute } from 'next';

// Datos para "Agregar a pantalla de inicio" (Android/Chrome).
// Solo metadatos de app: no cambia nada visible de la página.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Sloth Rent a Car',
    short_name: 'Sloth Rent a Car',
    description: 'Alquiler de autos en Costa Rica',
    start_url: '/',
    display: 'standalone',
    background_color: '#1B4332',
    theme_color: '#1B4332',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
