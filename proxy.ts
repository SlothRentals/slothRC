import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';

const handler = createMiddleware(routing);

// Private panel (/panel) is protected with HTTP Basic Auth.
// Set PANEL_PASSWORD (and optionally PANEL_USER, default "admin") in the
// hosting environment. Without PANEL_PASSWORD the panel stays locked.
function panelAuth(request: NextRequest) {
  const password = process.env.PANEL_PASSWORD;
  const user = process.env.PANEL_USER || 'admin';
  const header = request.headers.get('authorization') ?? '';
  if (password && header.startsWith('Basic ')) {
    try {
      const [u, ...rest] = atob(header.slice(6)).split(':');
      if (u === user && rest.join(':') === password) {
        const res = NextResponse.next();
        res.headers.set('X-Robots-Tag', 'noindex, nofollow');
        return res;
      }
    } catch {
      // fall through to 401
    }
  }
  return new NextResponse('Acceso restringido', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="Sloth Panel", charset="UTF-8"' },
  });
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === '/panel' || pathname.startsWith('/panel/')) {
    return panelAuth(request);
  }
  return handler(request);
}

export const config = {
  matcher: ['/panel', '/panel/:path*', '/((?!api|_next|_vercel|.*\\..*).*)'],
};
