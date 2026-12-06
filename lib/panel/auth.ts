// Access control for the private owners' panel.
//
// Owners sign in at /panel/login with PANEL_PASSWORD. On success we set a
// signed, httpOnly session cookie. With "Recordarme" it lasts 90 days on that
// device; otherwise it ends when the browser closes (and expires in 12 h).
// The cookie is an HMAC of its expiry keyed by the password, so changing
// PANEL_PASSWORD signs everybody out. HTTP Basic Auth still works as a fallback.

export const SESSION_COOKIE = 'sloth_panel';
export const REMEMBER_SECONDS = 60 * 60 * 24 * 90; // 90 days
export const SHORT_SECONDS = 60 * 60 * 12; // 12 hours

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sign(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(`sloth-panel:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(payload)));
}

export function checkPassword(password: string, user?: string): boolean {
  const expected = process.env.PANEL_PASSWORD;
  if (!expected) return false;
  if (user !== undefined && user !== '' && user !== (process.env.PANEL_USER || 'admin')) return false;
  return safeEqual(password, expected);
}

/** Builds a session token valid for `seconds` from now. */
export async function createSession(seconds: number): Promise<string> {
  const secret = process.env.PANEL_PASSWORD;
  if (!secret) throw new Error('PANEL_PASSWORD no está configurada.');
  const exp = String(Math.floor(Date.now() / 1000) + seconds);
  return `${exp}.${await sign(exp, secret)}`;
}

export async function isValidSession(token: string | undefined): Promise<boolean> {
  const secret = process.env.PANEL_PASSWORD;
  if (!secret || !token) return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  if (Number(exp) < Date.now() / 1000) return false;
  return safeEqual(sig, await sign(exp, secret));
}

/** HTTP Basic Auth fallback (PANEL_USER, default "admin", + PANEL_PASSWORD). */
export function isPanelAuthorized(authorization: string | null): boolean {
  if (!authorization?.startsWith('Basic ')) return false;
  try {
    const decoded = atob(authorization.slice(6));
    const i = decoded.indexOf(':');
    if (i < 0) return false;
    return checkPassword(decoded.slice(i + 1), decoded.slice(0, i));
  } catch {
    return false;
  }
}

function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

/** For API routes: session cookie or Basic Auth. */
export async function isRequestAuthorized(req: Request): Promise<boolean> {
  return (
    (await isValidSession(readCookie(req.headers.get('cookie'), SESSION_COOKIE))) ||
    isPanelAuthorized(req.headers.get('authorization'))
  );
}
