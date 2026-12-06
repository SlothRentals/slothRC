import { isRequestAuthorized } from '@/lib/panel/auth';
import { readDoc } from '@/lib/panel/files';

export const dynamic = 'force-dynamic';

// Streams a guest document to a signed-in owner. Never cached.
export async function GET(req: Request) {
  if (!(await isRequestAuthorized(req))) return new Response('No autorizado', { status: 401 });
  const pathname = new URL(req.url).searchParams.get('path') || '';
  const doc = await readDoc(pathname);
  if (!doc) return new Response('No encontrado', { status: 404 });
  return new Response(doc.body as BodyInit, {
    headers: {
      'Content-Type': doc.contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      'Content-Disposition': 'inline',
    },
  });
}
