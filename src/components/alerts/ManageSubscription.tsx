'use client';

import { useEffect, useRef, useState } from 'react';
import Link from '@/components/site/Link';
import { Check } from 'lucide-react';
import { levelLabel, type AlertLevel } from '@/lib/alerts';
import { track } from '@/lib/analytics';
import { btnPrimary, btnSecondary } from '@/components/ui';
import LevelPicker from './LevelPicker';
import { forgetHashParams, useHashParams } from './useHashParams';

// Linkul din e-mail, ținut doar în fila deschisă (sessionStorage), ca reîncărcarea paginii să nu-l piardă.
const LINK_KEY = 'lastraja-link-alerte';

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; email: string; level: AlertLevel }
  | { kind: 'no_link' }
  | { kind: 'gone' }
  | { kind: 'unsubscribed' }
  | { kind: 'error' };

async function call(token: string, body: Record<string, string>) {
  const r = await fetch('/api/preferences', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, ...body }) });
  return { ok: r.ok, status: r.status, body: (await r.json().catch(() => ({}))) as { email?: string; level?: AlertLevel } };
}

export default function ManageSubscription() {
  const params = useHashParams(LINK_KEY);
  const token = useRef<string | null>(null);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [level, setLevel] = useState<AlertLevel>('yellow');
  const [saved, setSaved] = useState<AlertLevel | null>(null);
  const [busy, setBusy] = useState(false);
  // Ce n-a mers la ultima apăsare; formularul rămâne pe loc, ca butonul să se poată apăsa din nou.
  const [failed, setFailed] = useState<'level' | 'unsubscribe' | null>(null);
  // Venit din linkul „Dezabonează-te”: butonul de dezabonare e primul lucru pe care îl vezi.
  const leaving = params?.get('a') === 'dezabonare';

  const gone = () => {
    forgetHashParams(LINK_KEY);
    setState({ kind: 'gone' });
  };

  useEffect(() => {
    if (!params || token.current) return;
    token.current = params.get('t');
    if (!token.current) {
      setState({ kind: 'no_link' });
      return;
    }
    call(token.current, { action: 'get' })
      .then((r) => {
        if (r.ok && r.body.level && r.body.email) {
          setState({ kind: 'ready', email: r.body.email, level: r.body.level });
          setLevel(r.body.level);
        } else if (r.status === 404) gone();
        else setState({ kind: 'error' });
      })
      .catch(() => setState({ kind: 'error' }));
  }, [params]);

  const save = async () => {
    if (!token.current || state.kind !== 'ready') return;
    setBusy(true);
    setFailed(null);
    const r = await call(token.current, { action: 'level', level }).catch(() => null);
    setBusy(false);
    if (r?.ok) {
      setState({ ...state, level });
      setSaved(level);
      track('alert_level_change', { level });
    } else if (r?.status === 404) gone();
    else setFailed('level');
  };

  const unsubscribe = async () => {
    if (!token.current) return;
    setBusy(true);
    setFailed(null);
    const r = await call(token.current, { action: 'unsubscribe' }).catch(() => null);
    setBusy(false);
    if (r?.ok) {
      forgetHashParams(LINK_KEY);
      setState({ kind: 'unsubscribed' });
      track('unsubscribe');
    } else if (r?.status === 404) gone();
    else setFailed('unsubscribe');
  };

  if (state.kind === 'loading') {
    return (
      <p role="status" className="mt-6 text-lg text-muted">
        Căutăm abonarea…
      </p>
    );
  }

  if (state.kind === 'unsubscribed' || state.kind === 'gone') {
    return (
      <div role="status" className="mt-6">
        <p className="flex items-start gap-3 text-lg leading-8 text-ink">
          {state.kind === 'unsubscribed' && <Check className="mt-1.5 h-5 w-5 shrink-0" aria-hidden />}
          {state.kind === 'unsubscribed'
            ? 'Gata, te-am scos din listă și am șters adresa. Nu mai primești e-mailuri de la noi.'
            : 'Linkul nu mai corespunde unei abonări. Dacă te-ai dezabonat, nu trebuie să faci nimic. Dacă încă primești alerte, deschide linkul din cel mai nou e-mail.'}
        </p>
        <Link href="/abonare" className={`${btnSecondary} mt-8 min-h-12 px-5`}>
          Abonează-te din nou
        </Link>
      </div>
    );
  }

  if (state.kind === 'error' || state.kind === 'no_link') {
    return (
      <p role="alert" className="mt-6 text-lg leading-8 text-ink">
        {state.kind === 'error'
          ? 'Nu am putut încărca preferințele. Verifică legătura la internet și deschide din nou linkul din e-mail.'
          : 'Ca să schimbi nivelul sau să te dezabonezi, deschide linkul „Schimbă nivelul” sau „Dezabonează-te” din josul oricărei alerte. Fără el nu știm despre ce adresă e vorba, deci nu am schimbat nimic acum. Dacă te-ai dezabonat deja, nu mai ai nimic de făcut.'}
      </p>
    );
  }

  const failure = (what: 'level' | 'unsubscribe', text: string) =>
    failed === what && (
      <p role="alert" className="mt-3 text-[15px] font-semibold leading-7 text-ink">
        {text}
      </p>
    );

  const unsubscribeBlock = (
    <div className={leaving ? 'mt-8' : 'mt-12 border-t border-line pt-8'}>
      <h2 className="text-lg font-semibold text-ink">Nu mai vrei alertele?</h2>
      <p className="mt-2 text-[15px] leading-7 text-body">Te scoatem din listă și ștergem adresa. Te poți abona din nou oricând.</p>
      <button type="button" disabled={busy} onClick={() => void unsubscribe()} className={`${leaving ? btnPrimary : btnSecondary} mt-4 min-h-12 px-5`}>
        Dezabonează-mă
      </button>
      {failure('unsubscribe', 'Nu te-am dezabonat încă: ceva n-a mers. Verifică legătura la internet și apasă din nou.')}
    </div>
  );

  return (
    <div className="mt-6">
      <p className="text-lg leading-8 text-muted">
        Alertele pentru <strong className="font-semibold text-ink">{state.email}</strong>: acum primești „{levelLabel(state.level)}”.
      </p>
      {leaving && unsubscribeBlock}
      <form
        className={leaving ? 'mt-12 border-t border-line pt-8' : 'mt-8'}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <LevelPicker value={level} onChange={setLevel} legend="Schimbă nivelul" />
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button type="submit" disabled={busy || level === state.level} className={`${leaving ? btnSecondary : btnPrimary} min-h-12 px-6`}>
            Salvează
          </button>
          <p role="status" className="text-sm text-muted">
            {saved && saved === state.level && `Salvat. De la următorul e-mail primești „${levelLabel(saved)}”.`}
          </p>
        </div>
        {failure('level', 'Nivelul nu s-a schimbat încă: ceva n-a mers. Verifică legătura la internet și apasă din nou „Salvează”.')}
      </form>
      {!leaving && unsubscribeBlock}
    </div>
  );
}
