'use client';

import { useEffect, useState } from 'react';

// Ce au căutat cititorii în ultima lună fără să găsească vreun proiect, parlamentar sau articol (worker/search.ts,
// listEmptySearches). Textul e scris de necunoscuți: doar text, fără linkuri.
interface Row {
  q: string;
  n: number;
  last: string;
}

export default function AdminSearches() {
  const [data, setData] = useState<{ days: number; searches: Row[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch('/api/admin/searches', { credentials: 'same-origin', redirect: 'manual' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setData)
      .catch(() => setFailed(true));
  }, []);

  return (
    <section aria-labelledby="cautari-goale" className="mt-14">
      <h2 id="cautari-goale" className="text-base font-semibold text-ink">
        Căutări fără rezultat
      </h2>
      <p className="mt-1 text-sm text-muted">Niciun proiect, parlamentar sau articol, în ultimele {data?.days ?? 30} de zile. Legile găsite în bibliotecă nu se numără aici.</p>
      {failed && <p className="mt-3 text-sm text-risk-red-text">Lista nu s-a încărcat.</p>}
      {data && data.searches.length === 0 && <p className="mt-3 text-sm text-body">Nicio căutare fără rezultat.</p>}
      {data && data.searches.length > 0 && (
        <ul className="mt-3 max-h-96 max-w-xl divide-y divide-line overflow-y-auto border-y border-line text-sm">
          {data.searches.map((s) => (
            <li key={s.q} className="flex gap-4 py-2">
              <span className="min-w-0 flex-1 break-words text-ink">{s.q}</span>
              <span className="tabular-nums text-body">{s.n}×</span>
              <span className="tabular-nums text-muted">{s.last}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
