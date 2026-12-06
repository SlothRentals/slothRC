import type { Metadata } from 'next';
import { Kaushan_Script } from 'next/font/google';
import GuestForm from '@/components/registro/GuestForm';

const script = Kaushan_Script({ weight: '400', subsets: ['latin'], variable: '--font-script', display: 'swap' });

export const metadata: Metadata = {
  title: 'Registro de reserva · Booking registration',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function RegistroPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className={script.variable}>
      <GuestForm token={token} />
    </div>
  );
}
