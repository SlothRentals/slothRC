import type { Metadata, Viewport } from 'next';
import AdminPanel from '@/components/panel/AdminPanel';

export const metadata: Metadata = {
  title: 'Panel',
  // Lets the owners save the panel to the home screen, which the iPhone requires for notifications.
  manifest: '/panel.webmanifest',
  appleWebApp: { capable: true, title: 'Sloth Panel', statusBarStyle: 'black' },
  icons: { apple: '/images/panel/apple-icon.png' },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#0f2a1f' };

export default function PanelPage() {
  return <AdminPanel />;
}
