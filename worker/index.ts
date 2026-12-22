// Worker-ul din fața site-ului static. Răspunde doar la /api/*, /admin*, /acte* și /documente/* (vezi run_worker_first în
// wrangler.jsonc); orice altă cerere ajunge direct la fișierele din out/, iar cele fără fișier vin tot aici (missing.ts).
//
// /acte, /acte/*              paginile actelor și API-ul lor (/acte/api/…), de la serverul de pe VM, cu cache (acte.ts)
// /documente/*                copiile noastre ale PDF-urilor parlamentare, din R2 (documente.ts); amprente.json e static
//
// /api/report                 rapoartele cititorilor despre greșeli în analize (report.ts)
// /api/report/result          rezultatul verificării, pe e-mail, doar cu DIGEST_TOKEN (report.ts)
// /api/report/act             rapoartele despre acte și legături, din formularul paginilor /acte (act-report.ts)
// /api/subscribe, /api/confirm, /api/preferences, /api/unsubscribe   alertele pe e-mail (subscribe.ts)
// /api/digest, /api/digest/stats   trimiterea ediției zilnice, doar cu DIGEST_TOKEN (digest.ts)
// /api/mail/events            anunțurile Resend despre adrese care resping mesajele, semnate (mail.ts)
// /api/cauta                  jurnalul căutărilor de pe /cauta, fără date care să identifice pe cineva (search.ts)
// /api/mcp                    MCP-ul public, doar citire, fără cont (mcp.ts); orice metodă, nu doar POST
// /api/run                    actualizarea zilnică anunță că a pornit și că a terminat, doar cu DIGEST_TOKEN (watch.ts)
// /admin*, /api/admin/*       panoul rapoartelor, doar după Cloudflare Access și verificarea JWT-ului lui (access.ts, admin.ts)
// orice adresă fără fișier     301 spre pagina bună pentru adresele greșite cunoscute, altfel 404 (missing.ts)
// cron la 15 minute           confirmările rămase la coadă (subscribe.ts, sendQueued), ștergerile cu termen (cleanup.ts) și
//                             supravegherea actualizării zilnice: un e-mail când rularea zilei lipsește sau nu se
//                             termină (watch.ts, watchRun)

import { requireAdmin } from './access';
import { handleAdmin } from './admin';
import { handleActReport } from './act-report';
import { handleActe, isActePath } from './acte';
import { cleanup } from './cleanup';
import { handleDigest, handleDigestStats } from './digest';
import { handleDocumente, isDocumentePath } from './documente';
import { json, logError } from './http';
import { handleMailEvents } from './mail';
import { handleMcp } from './mcp';
import { redirectMissing } from './missing';
import { handleReport, handleReportResult } from './report';
import { handleSearchLog } from './search';
import { handleConfirm, handlePreferences, handleSubscribe, handleUnsubscribe, sendQueued } from './subscribe';
import { handleRun, watchRun } from './watch';

type Handler = (request: Request, env: Env, url: URL) => Promise<Response>;

const isAdminPage = (path: string) => path === '/admin' || path.startsWith('/admin/');

/** Paginile panoului: aceleași fișiere statice, dar doar după verificare și fără indexare sau cache. */
async function adminPage(request: Request, env: Env, url: URL) {
  const user = await requireAdmin(request, env, url);
  if (user instanceof Response) return user;
  const res = await env.ASSETS.fetch(request);
  const out = new Response(res.body, res);
  out.headers.set('x-robots-tag', 'noindex, nofollow');
  out.headers.set('cache-control', 'no-store');
  return out;
}

const POST_ROUTES: Record<string, Handler> = {
  '/api/report': handleReport,
  '/api/report/result': handleReportResult,
  '/api/subscribe': handleSubscribe,
  '/api/confirm': handleConfirm,
  '/api/preferences': handlePreferences,
  '/api/digest': handleDigest,
  '/api/mail/events': handleMailEvents,
  '/api/cauta': handleSearchLog,
  '/api/run': handleRun,
};

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (isActePath(url.pathname)) return await handleActe(request, env, ctx, url);
      if (isDocumentePath(url.pathname)) return await handleDocumente(request, env, url);
      if (isAdminPage(url.pathname)) return await adminPage(request, env, url);
      if (url.pathname === '/api/admin' || url.pathname.startsWith('/api/admin/')) {
        const user = await requireAdmin(request, env, url);
        return user instanceof Response ? user : await handleAdmin(request, env, url, user);
      }
      if (url.pathname === '/api/mcp') return await handleMcp(request, env);
      if (url.pathname === '/api/report/act') return await handleActReport(request, env);
      if (url.pathname === '/api/unsubscribe') return await handleUnsubscribe(request, env, url);
      if (url.pathname === '/api/digest/stats' && request.method === 'GET') return await handleDigestStats(request, env);
      const handler = POST_ROUTES[url.pathname];
      if (handler) {
        if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } });
        return await handler(request, env, url);
      }
    } catch (err) {
      logError(`${url.pathname.slice(5)}_failed`, err);
      return json({ error: 'server' }, 500);
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'not_found' }, 404);
    // Aici ajung doar cererile fără fișier în out/ (restul le servește Cloudflare direct): 404, sau 301 dacă știm adresa bună.
    const res = await redirectMissing(request, env, url, await env.ASSETS.fetch(request));
    if (res.status !== 404) return res;
    // not_found_handling e „none” (altfel Cloudflare servea 404.html fără să mai cheme Worker-ul, deci fără redirecționări):
    // pagina de 404 o dăm noi, cu statusul 404.
    const page = await env.ASSETS.fetch(new Request(new URL('/404', url), { method: 'GET' }));
    return new Response(request.method === 'HEAD' ? null : page.body, { status: 404, headers: page.headers });
  },
  // La 15 minute: confirmările rămase la coadă când trimiterea n-a mers din motive care nu țin de adresă (subscribe.ts),
  // datele care și-au atins termenul de păstrare (cleanup.ts) și rularea zilei, dacă lipsește sau nu s-a terminat (watch.ts).
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(sendQueued(env).catch((err) => logError('queue_failed', err)));
    ctx.waitUntil(cleanup(env).catch((err) => logError('cleanup_failed', err)));
    ctx.waitUntil(watchRun(env).catch((err) => logError('watch_failed', err)));
  },
} satisfies ExportedHandler<Env>;
