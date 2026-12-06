import { NextResponse } from 'next/server';
import { REMEMBER_SECONDS, SESSION_COOKIE, SHORT_SECONDS, checkPassword, createSession } from '@/lib/panel/auth';

export const dynamic = 'force-dynamic';

// Signs an owner in and sets the panel session cookie.
export async function POST(req: Request) {
  let body: { password?: unknown; remember?: unknown } = {};
  try {
    body = await req.json();
  } catch {}
  const password = typeof body.password === 'string' ? body.password : '';
  const remember = body.remember !== false;

  if (!process.env.PANEL_PASSWORD) {
    return NextResponse.json({ error: 'El panel no tiene contraseña configurada (PANEL_PASSWORD).' }, { status: 503 });
  }
  if (!checkPassword(password)) {
    // Small delay to slow down guessing.
    await new Promise((r) => setTimeout(r, 800));
    return NextResponse.json({ error: 'Contraseña incorrecta.' }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await createSession(remember ? REMEMBER_SECONDS : SHORT_SECONDS), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/panel',
    ...(remember ? { maxAge: REMEMBER_SECONDS } : {}),
  });
  return res;
}
