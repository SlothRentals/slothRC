import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from '@/lib/panel/auth';

export const dynamic = 'force-dynamic';

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, '', { httpOnly: true, path: '/panel', maxAge: 0 });
  return res;
}
