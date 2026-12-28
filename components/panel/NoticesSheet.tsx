'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Notice } from '@/lib/panel/types';
import { cn } from '@/lib/utils';
import { IconAlert, IconBell, IconCalendar, IconCheck, IconForm, IconReceipt, IconWallet } from './PanelIcons';

const API = '/panel/api/notices';
const SEEN = 'sloth-panel-notices-seen';
const ICONS = { formulario: IconForm, gasto: IconReceipt, ingreso: IconWallet, reserva: IconCalendar, caja: IconWallet };

const post = (body: unknown) => fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/panel');
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/** Called when signing out: a device without a session gets no more notices. */
export async function turnOffPush() {
  const sub = await currentSubscription();
  if (!sub) return;
  await post({ action: 'off', endpoint: sub.endpoint });
  await sub.unsubscribe();
}

export function useNotices() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [publicKey, setPublicKey] = useState('');
  const [seen, setSeen] = useState('');

  const load = useCallback(async () => {
    const res = await fetch(API, { cache: 'no-store' }).catch(() => null);
    if (!res?.ok) return;
    const d = (await res.json()) as { notices: Notice[]; publicKey: string };
    setNotices(d.notices);
    setPublicKey(d.publicKey);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read from this device once mounted
    setSeen(localStorage.getItem(SEEN) ?? '');
    load();
    // Keeps this device registered (for example after the panel password changes).
    currentSubscription().then((sub) => sub && post({ action: 'on', device: sub.toJSON() })).catch(() => {});
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  const markSeen = useCallback(() => {
    if (!notices[0]) return;
    localStorage.setItem(SEEN, notices[0].at);
    setSeen(notices[0].at);
  }, [notices]);

  return { notices, publicKey, unread: notices.filter((n) => n.at > seen).length, seen, load, markSeen };
}

type PushState = 'cargando' | 'activado' | 'apagado' | 'bloqueado' | 'instalar' | 'incompatible';

function PushSettings({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<PushState>('cargando');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const check = async (): Promise<PushState> => {
      // iPhone only allows notifications for a site saved to the home screen.
      if (!pushSupported()) return isApple() ? 'instalar' : 'incompatible';
      if (Notification.permission === 'denied') return 'bloqueado';
      return (await currentSubscription()) ? 'activado' : 'apagado';
    };
    check().then(setState, () => setState('incompatible'));
  }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMsg('');
    try {
      await action();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo completar.');
    }
    setBusy(false);
  };

  const check = async (res: Response) => {
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Error ${res.status}`);
  };

  const turnOn = () =>
    run(async () => {
      const permission = await Notification.requestPermission();
      if (permission === 'denied') return setState('bloqueado');
      if (permission !== 'granted') return;
      await navigator.serviceWorker.register('/panel-sw.js', { scope: '/panel' });
      // "ready" never settles on pages outside the scope, but /panel is inside it.
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
      try {
        await check(await post({ action: 'on', device: sub.toJSON() }));
      } catch (e) {
        await sub.unsubscribe();
        throw e;
      }
      setState('activado');
      await check(await post({ action: 'test', endpoint: sub.endpoint }));
      setMsg('Listo. Te enviamos un aviso de prueba.');
    });

  const test = () =>
    run(async () => {
      await check(await post({ action: 'test', endpoint: (await currentSubscription())?.endpoint }));
      setMsg('Aviso de prueba enviado.');
    });

  const turnOff = () =>
    run(async () => {
      await turnOffPush();
      setState('apagado');
    });

  if (state === 'cargando') return null;
  return (
    <div className="rounded-xl bg-cream p-3 text-sm">
      {state === 'activado' && (
        <>
          <p className="font-semibold text-forest"><IconCheck className="inline h-4 w-4 align-[-3px]" /> Avisos activados en este dispositivo</p>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={test} className="flex-1 rounded-lg border border-forest px-3 py-2 font-semibold text-forest disabled:opacity-50">Probar</button>
            <button type="button" disabled={busy} onClick={turnOff} className="flex-1 rounded-lg border border-forest/20 px-3 py-2 text-forest-muted disabled:opacity-50">Desactivar</button>
          </div>
        </>
      )}
      {state === 'apagado' && (
        <>
          <p className="text-forest-dark">Recibe un aviso en este dispositivo cuando llegue un formulario, un gasto, un ingreso o una reserva, aunque el panel esté cerrado.</p>
          <button type="button" disabled={busy || !publicKey} onClick={turnOn} className="mt-3 w-full rounded-xl bg-forest py-3 text-base font-semibold text-white disabled:opacity-50">{busy ? 'Activando…' : 'Activar avisos'}</button>
        </>
      )}
      {state === 'instalar' && (
        <>
          <p className="font-semibold text-forest">Para recibir avisos en el iPhone</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-forest-dark">
            <li>En Safari, toca Compartir y luego &ldquo;Agregar a pantalla de inicio&rdquo;.</li>
            <li>Abre el panel desde ese ícono e inicia sesión.</li>
            <li>Vuelve a esta campana y toca &ldquo;Activar avisos&rdquo;.</li>
          </ol>
        </>
      )}
      {state === 'bloqueado' && <p className="text-rose-700"><IconAlert className="inline h-4 w-4 align-[-3px]" /> Las notificaciones están bloqueadas para esta página. Permítelas en los ajustes del navegador o del teléfono y vuelve a abrir el panel.</p>}
      {state === 'incompatible' && <p className="text-forest-muted">Este navegador no permite notificaciones. Abre el panel en Chrome para activarlas.</p>}
      {msg && <p className="mt-2 text-forest-muted">{msg}</p>}
    </div>
  );
}

const when = (iso: string) => new Date(iso).toLocaleString('es-CR', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Costa_Rica' });

export default function NoticesSheet({ notices, publicKey, seen, onOpen, onClose }: { notices: Notice[]; publicKey: string; seen: string; onOpen: (url: string) => void; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/40 sm:items-start sm:p-4" onClick={onClose}>
      <div role="dialog" aria-label="Avisos" className="flex w-full max-w-lg flex-col bg-white shadow-xl sm:mt-8 sm:max-h-[85vh] sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-forest/10 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5">
          <h3 className="font-heading text-lg font-semibold text-forest">Avisos</h3>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="flex h-10 w-10 items-center justify-center rounded-full text-2xl leading-none text-gray-500 hover:bg-cream">×</button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
          <PushSettings publicKey={publicKey} />
          {notices.length ? (
            <ul className="divide-y divide-forest/10">
              {notices.map((n) => {
                const Icon = ICONS[n.kind] ?? IconBell;
                return (
                  <li key={n.id}>
                    <button type="button" onClick={() => onOpen(n.url)} className="flex w-full items-start gap-3 py-3 text-left">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sand text-forest"><Icon className="h-5 w-5" /></span>
                      <span className="min-w-0 flex-1">
                        <span className={cn('block text-sm text-forest-dark', n.at > seen ? 'font-bold' : 'font-medium')}>{n.title}</span>
                        <span className="block break-words text-sm text-forest-muted">{n.body}</span>
                        <span className="block text-xs text-gray-500">{when(n.at)}</span>
                      </span>
                      {n.at > seen && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-amber" aria-label="Sin leer" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-gray-500">Todavía no hay avisos.</p>
          )}
        </div>
      </div>
    </div>
  );
}
