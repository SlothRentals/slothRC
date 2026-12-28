// Line icons for the owners' panel (same stroke style as components/icons.tsx).
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;

function Svg({ children, className = 'h-5 w-5', ...props }: P) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className} {...props}>
      {children}
    </svg>
  );
}

export const IconCalendar = (p: P) => (
  <Svg {...p}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /><path d="M7.5 13h2M11 13h2M14.5 13h2M7.5 16.5h2M11 16.5h2" /></Svg>
);
export const IconCar = (p: P) => (
  <Svg {...p}><path d="M5 16.5V12l1.8-4.6A2 2 0 0 1 8.7 6h6.6a2 2 0 0 1 1.9 1.4L19 12v4.5" /><path d="M3.5 16.5h17v2a1 1 0 0 1-1 1H18a1 1 0 0 1-1-1v-1H7v1a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1z" /><path d="M5 12h14" /><circle cx="7.75" cy="14.25" r=".6" fill="currentColor" /><circle cx="16.25" cy="14.25" r=".6" fill="currentColor" /></Svg>
);
export const IconList = (p: P) => (
  <Svg {...p}><rect x="5" y="3.5" width="14" height="17" rx="2.5" /><path d="M9 3.5h6v2.5H9z" /><path d="M8.5 10.5h7M8.5 14h7M8.5 17.5h4" /></Svg>
);
export const IconReceipt = (p: P) => (
  <Svg {...p}><path d="M6 3.5h12v17l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4z" /><path d="M9 8h6M9 11.5h6M9 15h3.5" /></Svg>
);
export const IconChart = (p: P) => (
  <Svg {...p}><path d="M4 20h16" /><rect x="5.5" y="12" width="3" height="6" rx=".8" /><rect x="10.5" y="7.5" width="3" height="10.5" rx=".8" /><rect x="15.5" y="4" width="3" height="14" rx=".8" /></Svg>
);
export const IconWallet = (p: P) => (
  <Svg {...p}><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H17v2.5" /><rect x="4" y="7.5" width="16.5" height="12" rx="2.5" /><path d="M20.5 11.5h-4a2 2 0 0 0 0 4h4" /><circle cx="16.75" cy="13.5" r=".6" fill="currentColor" /></Svg>
);
export const IconLock = (p: P) => (
  <Svg {...p}><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /><path d="M12 14.5v2" /></Svg>
);
export const IconAlert = (p: P) => (
  <Svg {...p}><path d="M12 4 21 19.5H3z" /><path d="M12 10v4.5" /><circle cx="12" cy="17" r=".6" fill="currentColor" /></Svg>
);
export const IconEye = (p: P) => (
  <Svg {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></Svg>
);
export const IconIdCard = (p: P) => (
  <Svg {...p}><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><circle cx="8.5" cy="11" r="2" /><path d="M5.5 16c.6-1.4 1.7-2 3-2s2.4.6 3 2" /><path d="M14 10h4M14 13.5h3" /></Svg>
);
export const IconFile = (p: P) => (
  <Svg {...p}><path d="M6.5 3.5h7.5l4 4v13h-11.5z" /><path d="M14 3.5v4h4" /><path d="M9.5 12.5h5M9.5 16h5" /></Svg>
);
export const IconForm = (p: P) => (
  <Svg {...p}><rect x="4.5" y="3.5" width="15" height="17" rx="2.5" /><path d="m8 9 1.3 1.3L11.8 8" /><path d="M13.5 9.5h3" /><path d="m8 14.5 1.3 1.3 2.5-2.3" /><path d="M13.5 15h3" /></Svg>
);
export const IconLink = (p: P) => (
  <Svg {...p}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></Svg>
);
export const IconMail = (p: P) => (
  <Svg {...p}><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="m4 7 8 6 8-6" /></Svg>
);
export const IconPin = (p: P) => (
  <Svg {...p}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></Svg>
);
export const IconCheck = (p: P) => (
  <Svg {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></Svg>
);
export const IconBan = (p: P) => (
  <Svg {...p}><circle cx="12" cy="12" r="8" /><path d="m6.5 6.5 11 11" /></Svg>
);
export const IconBell = (p: P) => (
  <Svg {...p}><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" /><path d="M10 21h4" /></Svg>
);
