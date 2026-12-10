import { isRequestAuthorized } from '@/lib/panel/auth';
import { emailConfigured } from '@/lib/panel/email';
import { storageMode } from '@/lib/panel/store';
import { uploadsAvailable } from '@/lib/panel/files';

export const dynamic = 'force-dynamic';

// Tells the panel which optional features are configured (no secrets returned).
export async function GET(req: Request) {
  if (!(await isRequestAuthorized(req))) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }
  return Response.json(
    { email: emailConfigured(), ai: Boolean(process.env.ANTHROPIC_API_KEY), storage: storageMode, uploads: uploadsAvailable() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
