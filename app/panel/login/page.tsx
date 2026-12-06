import type { Metadata } from 'next';
import PanelLogin from '@/components/panel/PanelLogin';

export const metadata: Metadata = {
  title: 'Panel · Iniciar sesión',
  robots: { index: false, follow: false },
};

export default function PanelLoginPage() {
  return <PanelLogin />;
}
