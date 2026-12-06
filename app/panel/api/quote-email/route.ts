import { isPanelAuthorized } from '@/lib/panel/auth';
import { quoteEmail, sendEmail } from '@/lib/panel/email';

export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'no-store' };

export async function POST(req: Request) {
  if (!isPanelAuthorized(req.headers.get('authorization'))) {
    return Response.json({ error: 'No autorizado' }, { status: 401, headers: noStore });
  }
  const body = (await req.json().catch(() => null)) as {
    to?: string; name?: string; pdfBase64?: string; filename?: string; summaryEs?: string; summaryEn?: string;
  } | null;
  if (!body?.to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.to) || !body.pdfBase64) {
    return Response.json({ error: 'Falta el correo del cliente o el PDF' }, { status: 400, headers: noStore });
  }
  if (body.pdfBase64.length > 4_000_000) {
    return Response.json({ error: 'PDF demasiado grande' }, { status: 400, headers: noStore });
  }
  try {
    const { subject, html } = quoteEmail(body.name ?? '', body.summaryEs ?? '', body.summaryEn ?? '');
    await sendEmail({
      to: body.to,
      subject,
      html,
      attachments: [{ filename: body.filename || 'cotizacion-sloth.pdf', content: body.pdfBase64 }],
    });
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Error' }, { status: 500, headers: noStore });
  }
}
