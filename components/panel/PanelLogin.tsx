'use client';

import { useState } from 'react';

export default function PanelLogin() {
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/panel/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, remember }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      window.location.replace('/panel');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-forest-dark px-5 py-10">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5 rounded-3xl bg-cream p-6 shadow-2xl">
        <div className="-mx-6 -mt-6 flex flex-col items-center gap-2 rounded-t-3xl bg-forest-dark px-6 pb-5 pt-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/LOGOSLOTH.png" alt="Sloth Rent a Car" className="h-16 w-auto" />
          <p className="text-sm font-medium text-white/80">Panel privado 🦥🍃</p>
        </div>

        {/* Hidden username so the phone's password manager saves the login too. */}
        <input type="text" name="username" autoComplete="username" value="admin" readOnly hidden />

        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-forest-dark">Contraseña</span>
          <div className="flex rounded-xl border border-sand bg-white focus-within:ring-2 focus-within:ring-amber">
            <input
              type={show ? 'text' : 'password'}
              name="password"
              autoComplete="current-password"
              autoFocus
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="min-w-0 flex-1 rounded-xl bg-transparent px-4 py-3 text-base outline-none"
            />
            <button type="button" onClick={() => setShow((s) => !s)} className="px-4 text-sm font-medium text-forest-muted" aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
              {show ? 'Ocultar' : 'Ver'}
            </button>
          </div>
        </label>

        <label className="flex items-center gap-3 rounded-xl bg-white px-4 py-3">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-5 w-5 accent-amber" />
          <span className="text-sm text-forest-dark">
            <span className="font-semibold">Recordarme en este dispositivo</span>
            <span className="block text-xs text-forest-muted">No te pedirá la contraseña por 90 días.</span>
          </span>
        </label>

        {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">⚠️ {error}</p>}

        <button type="submit" disabled={busy || !password} className="w-full rounded-xl bg-amber py-3.5 text-base font-bold text-forest-dark transition hover:bg-amber-light disabled:opacity-60">
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}
