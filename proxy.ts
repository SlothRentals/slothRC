import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { isPanelAuthorized } from './lib/panel/auth';

const handler = createMiddleware(routing);

// Private owners' panel (/panel and its API under /panel/api) is protected
// with HTTP Basic Auth. Set PANEL_PASSWORD (and optionally PANEL_USER,
// default "admin") in the hosting environment; without it the panel is locked.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === '/panel' || pathname.startsWith('/panel/')) {
    if (isPanelAuthorized(request.headers.get('authorization'))) {
      const res = NextResponse.next();
      res.headers.set('X-Robots-Tag', 'noindex, nofollow');
      return res;
    }
    return new NextResponse('Acceso restringido', {
      status: 401,
      headers: { 'WWW-Authenticate': 'Basic realm="Sloth Panel", charset="UTF-8"' },
    });
  }
  return handler(request);
}

export const config = {
  matcher: ['/panel', '/panel/:path*', '/((?!api|_next|_vercel|.*\\..*).*)'],
};
