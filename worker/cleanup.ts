// Ștergerile cu termen promise în /confidentialitate, din cronul de 15 minute (index.ts). Rapoartele despre analize le
// șterge scripts/straja-reports.mjs, care le și verifică; edițiile alertelor, digest.ts; rulările, watch.ts.

const DAY_MS = 86_400_000;
/** Rapoartele despre acte, după ce s-a luat o decizie; cele deschise rămân, pentru că țin legătura „contestată”. */
const ACT_REPORT_DAYS = 90;
const SEARCH_DAYS = 365;

export async function cleanup(env: Env, now = Date.now()) {
  const ago = (days: number) => new Date(now - days * DAY_MS).toISOString();
  await env.DB.batch([
    // Cererile de abonare neconfirmate, când expiră linkul din e-mail (CONFIRM_HOURS în subscribe.ts).
    env.DB.prepare("DELETE FROM subscribers WHERE status = 'pending' AND confirm_expires < ?").bind(ago(0)),
    env.DB.prepare("DELETE FROM act_reports WHERE status IN ('confirmed', 'rejected', 'spam') AND admin_at < ?").bind(ago(ACT_REPORT_DAYS)),
    env.DB.prepare('DELETE FROM searches WHERE day < ?').bind(ago(SEARCH_DAYS).slice(0, 10)),
  ]);
}
