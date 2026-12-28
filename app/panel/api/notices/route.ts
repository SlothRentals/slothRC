import { isRequestAuthorized } from '@/lib/panel/auth';
import { accessFingerprint, makeNotice, publicPushKey, push } from '@/lib/panel/notify';
import { deleteDevice, listDevices, listNotices, saveDevice, type Device } from '@/lib/panel/notifyStore';

export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: noStore });

export async function GET(req: Request) {
  if (!(await isRequestAuthorized(req))) return json({ error: 'No autorizado' }, 401);
  try {
    const [notices, publicKey] = await Promise.all([listNotices(), publicPushKey()]);
    return json({ notices, publicKey });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Error' }, 500);
  }
}

// { action: 'on', device } turns notifications on for a device,
// { action: 'off', endpoint } turns them off, { action: 'test', endpoint } sends a sample.
export async function POST(req: Request) {
  if (!(await isRequestAuthorized(req))) return json({ error: 'No autorizado' }, 401);
  const b = (await req.json().catch(() => ({}))) as { action?: string; endpoint?: unknown; device?: Partial<Device> };
  try {
    if (b.action === 'on') {
      const { endpoint, keys } = b.device ?? {};
      if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || endpoint.length > 1000 || typeof keys?.p256dh !== 'string' || typeof keys.auth !== 'string') {
        return json({ error: 'Dispositivo inválido' }, 400);
      }
      await saveDevice({ endpoint, keys: { p256dh: keys.p256dh.slice(0, 200), auth: keys.auth.slice(0, 100) }, access: accessFingerprint(), addedAt: new Date().toISOString() });
      return json({ ok: true });
    }
    if (b.action === 'off') {
      await deleteDevice(String(b.endpoint ?? ''));
      return json({ ok: true });
    }
    if (b.action === 'test') {
      const device = (await listDevices()).find((d) => d.endpoint === b.endpoint);
      if (!device) return json({ error: 'Este dispositivo no tiene los avisos activados.' }, 404);
      const sent = await push([device], makeNotice({ kind: 'caja', title: 'Aviso de prueba', body: 'Los avisos del panel funcionan en este dispositivo.', url: '/panel' }));
      return sent ? json({ ok: true }) : json({ error: 'No se pudo enviar el aviso. Desactívalos y actívalos de nuevo.' }, 502);
    }
    return json({ error: 'Acción desconocida' }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Error' }, 500);
  }
}
