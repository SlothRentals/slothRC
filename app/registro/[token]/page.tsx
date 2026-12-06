import type { Metadata } from 'next';
import GuestForm from '@/components/registro/GuestForm';

export const metadata: Metadata = {
  title: 'Registro de reserva · Booking registration',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function RegistroPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <GuestForm token={token} />;
}
