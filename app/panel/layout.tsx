import type { Metadata, Viewport } from 'next';

// Acceso directo del panel en el celular: se abre como app ("Sloth Panel"),
// directo en /panel, con el logo de Sloth.
export const metadata: Metadata = {
  manifest: '/panel.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Sloth Panel',
    statusBarStyle: 'default',
  },
};

export const viewport: Viewport = {
  themeColor: '#1B4332',
};

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return children;
}
