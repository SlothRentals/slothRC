import type { Metadata } from 'next';
import AdminPanel from '@/components/panel/AdminPanel';

export const metadata: Metadata = {
  title: 'Panel',
  robots: { index: false, follow: false },
};

export default function PanelPage() {
  return <AdminPanel />;
}
