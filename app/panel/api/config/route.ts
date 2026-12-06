import { isPanelAuthorized } from '@/lib/panel/auth';
import { emailConfigured } from '@/lib/panel/email';
import { storageMode } from '@/lib/panel/store';

export const dynamic = 'force-dynamic';

// Tells the panel which optional features are configured (no secrets returned).
export async function GET(req: Request) {
  if (!isPanelAuthorized(req.headers.get('authorization'))) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }
  return Response.json(
    { email: emailConfigured(), ai: Boolean(process.env.ANTHROPIC_API_KEY), storage: storageMode },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
