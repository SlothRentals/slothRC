import type { Metadata } from 'next';
import { Kaushan_Script } from 'next/font/google';
import GuestForm from '@/components/registro/GuestForm';

const script = Kaushan_Script({ weight: '400', subsets: ['latin'], variable: '--font-script', display: 'swap' });

export const metadata: Metadata = {
  title: 'Reserva y registro · Booking and registration',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// General link: the guest picks the vehicle and dates, then registers.
export default function RegistroGeneralPage() {
  return (
    <div className={script.variable}>
      <GuestForm token="nuevo" />
    </div>
  );
}
