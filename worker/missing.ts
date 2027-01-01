// Cererile pentru care out/ nu are niciun fișier ajung la Worker (fără Worker, Cloudflare ar răspunde direct cu 404.html).
// Înainte de 404, încercăm adresele greșite pe care le știm și trimitem 301 la pagina care există:
//
//   /camera/plx-122-2026-0   cheile React de pe paginile parlamentarilor (`${href}-${i}`, până pe 26 noiembrie 2026)
//                            ajungeau în datele din HTML; Google le-a luat drept adrese și le-a raportat ca 404
//   /legi/B517-2026          numărul scris cu majuscule, cum apare pe senat.ro
//   /trimiteri/BC-0055       numărul unui caz, cum scrie pe pagina lui
//   /camera/plx-747-2026     un proiect al Senatului ajuns la Cameră are o singură pagină, cea de la Senat, iar adresa de la
//                            Cameră dispare când e legat de el; ținta vine din /date/index-id.json, scris la fiecare build
//
// Ținta trebuie să existe în out/ (o întrebăm pe ASSETS), altfel rămâne 404-ul obișnuit.

import { normalizeId } from '../src/lib/bill-ids';

const SECTIONS = /^\/(legi|camera|parlamentari|trimiteri)\//;

export function candidates(pathname: string): string[] {
  const out: string[] = [];
  const lower = pathname.toLowerCase();
  if (lower !== pathname && SECTIONS.test(lower)) out.push(lower);
  const ghost = lower.match(/^(\/(?:legi|camera|parlamentari)\/[a-z0-9-]+?)-\d{1,3}$/);
  if (ghost) out.push(ghost[1]);
  return out;
}

/** Pagina pe care stă acum proiectul de la /camera/<slug>, după indexul numerelor; null când numărul nu duce la unul singur. */
async function movedBill(pathname: string, env: Env, url: URL): Promise<string | null> {
  const slug = pathname.match(/^\/camera\/([a-z0-9-]+)$/i)?.[1];
  if (!slug) return null;
  const res = await env.ASSETS.fetch(new Request(new URL('/date/index-id.json', url)));
  if (!res.ok) return null;
  const { ids } = (await res.json()) as { ids: Record<string, string> };
  const key = normalizeId(slug);
  const target = Object.hasOwn(ids, key) ? ids[key] : null;
  return target && `/${/^b\d/.test(target) ? 'legi' : 'camera'}/${target}`;
}

export async function redirectMissing(request: Request, env: Env, url: URL, notFound: Response): Promise<Response> {
  if (notFound.status !== 404 || (request.method !== 'GET' && request.method !== 'HEAD')) return notFound;
  const moved = await movedBill(url.pathname, env, url);
  for (const p of [...(moved && moved !== url.pathname ? [moved] : []), ...candidates(url.pathname)]) {
    const target = new URL(p, url);
    const res = await env.ASSETS.fetch(new Request(target, { method: 'HEAD' }));
    if (res.status === 200) {
      target.search = url.search;
      return new Response(null, { status: 301, headers: { location: target.toString(), 'cache-control': 'public, max-age=86400' } });
    }
  }
  return notFound;
}
