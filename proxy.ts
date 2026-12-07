import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { SESSION_COOKIE, isPanelAuthorized, isValidSession } from './lib/panel/auth';

const handler = createMiddleware(routing);

// Pages and endpoints of the private panel that must stay reachable without a session.
const PUBLIC_PANEL_PATHS = new Set(['/panel/login', '/panel/api/login', '/panel/api/logout']);

function noindex(res: NextResponse) {
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
}

// Private owners' panel (/panel and its API under /panel/api). Owners sign in
// at /panel/login with PANEL_PASSWORD and get a signed session cookie
// ("Recordarme" keeps it 90 days). Basic Auth still works as a fallback.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === '/panel' || pathname.startsWith('/panel/')) {
    if (PUBLIC_PANEL_PATHS.has(pathname)) return noindex(NextResponse.next());

    const authed =
      (await isValidSession(request.cookies.get(SESSION_COOKIE)?.value)) ||
      isPanelAuthorized(request.headers.get('authorization'));
    if (authed) return noindex(NextResponse.next());

    if (pathname.startsWith('/panel/api/')) {
      return noindex(NextResponse.json({ error: 'Sesión vencida. Vuelve a iniciar sesión.' }, { status: 401 }));
    }
    const url = request.nextUrl.clone();
    url.pathname = '/panel/login';
    url.search = '';
    return noindex(NextResponse.redirect(url));
  }
  // Guest registration form (private link sent by email/WhatsApp): no locale prefix.
  if (pathname === '/registro' || pathname.startsWith('/registro/')) return noindex(NextResponse.next());
  return handler(request);
}

export const config = {
  matcher: ['/panel', '/panel/:path*', '/((?!api|_next|_vercel|.*\\..*).*)'],
};
