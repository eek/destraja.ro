// Abrogările care nu dau starea „abrogat” (contract §3.3, v1.14): publicate, dar cu efect de la o zi care vine, sau căzute
// (ordonanța care abroga a fost respinsă ori declarată neconstituțională), sau numai pentru o parte ori cu o condiție.
// Pagina, API-ul, MCP-ul și imaginea spun aceeași propoziție, din repealSentence().

import { agree, agreeAll, dateRo, plural } from './format.mjs';
import { commaBelow } from './norm.mjs';

const isWhole = (g, r, effect) => r.effect === effect && r.units_raw == null && g.isConfirmed(r);

/** Legea care a respins ordonanța întreagă, sau null. */
const rejection = (g, act) => {
  const r = ['og', 'oug'].includes(act.kind) ? g.incoming(act.id).find((x) => isWhole(g, x, 'respinge') && g.byId(x.from_id)?.kind === 'lege') : null;
  return r ? g.byId(r.from_id) : null;
};

/**
 * O ordonanță abrogată de o lege și respinsă de alta, de obicei din același Monitor (OG nr. 19/2007): starea spune abrogarea,
 * iar lista are și respingerea, deci o numim. Același text pe pagină, în API și în MCP; null la celelalte acte.
 */
export function alsoRejected(g, act, { today, t, link }) {
  if (g.statusView(act, today)?.value !== 'abrogat') return null;
  const law = rejection(g, act);
  return law && law.id !== act.status_by ? t`Parlamentul a și respins ordonanța, prin ${link(law)}.` : null;
}

const textOf = (u) => [...(u.blocks || []).map((b) => b.text ?? ''), ...(u.children || []).map(textOf)].join(' ');

/**
 * Decizia Curții care a declarat neconstituțional actul întreg, sau null. O relație fără articol nu ajunge: Decizia nr. 923/2009
 * a admis excepția doar pentru o poziție din anexa OUG nr. 13/1998. Cerem propoziția din hotărâre: „constată că Ordonanța … nr. 43/2006
 * …, este neconstituțională”.
 */
function struckDown(g, act) {
  if (!/^\d+$/.test(act.number_norm ?? '')) return null;
  const said = new RegExp(
    `constat[ăa] c[ăa] (?:(?:dispozițiile|prevederile) )?(?:Ordonanț[^.;]{1,40}|Leg(?:ea|ii)) nr\\. ?${act.number_norm}(?:/| din [^/;]{4,20}[ /])${act.year}\\b(?:(?!constat[ăa] c[ăa])[^;]){0,700}?(?<! nu) (?:este|sunt) neconstituțional\\p{L}{0,3}(?!\\p{L})(?! (?:în (?!ansamblu|integral|întregime|total)|numai |doar |sub |cu ))`,
    'iu',
  );
  for (const r of g.incoming(act.id).filter((x) => isWhole(g, x, 'ccr_admite'))) {
    const by = g.byId(r.from_id);
    const doc = by && g.texts(by.id).at(-1)?.doc;
    if (doc && said.test(commaBelow(g.doc(doc).items.map((it) => (it.k === 'u' ? textOf(it.u) : '')).join('\n')).replace(/\s+/g, ' '))) return by;
  }
  return null;
}

/**
 * Ce se știe despre abrogarea fără stare a unui act, sau null când nu e niciuna:
 *   { by, day } abrogarea are efect de la o zi de după datele noastre;
 *   { by, rejected }, { by, struck } legea care a respins ordonanța, decizia care a declarat actul neconstituțional;
 *   { by, own } actul însuși e o ordonanță respinsă (OUG nr. 164/2000, abrogată întâi de o ordonanță respinsă și ea);
 *   { by, why } motivul scris de om în date („abia după ce se termină cadastrul …”), sau null când datele nu-l au.
 */
export function repealEnd(g, act, one = null) {
  const last = g.repealWithoutStatus(act);
  // Un act poate avea mai multe abrogări fără efect (un ordin comun, trecut cu fiecare număr al lui); `one`: cea despre care e vorba.
  const end = last && one ? { r: one, ahead: g.dayAhead(one) } : last;
  const by = end && g.byId(end.r.from_id);
  if (!by) return null;
  if (end.ahead) return { by, day: end.ahead };
  const own = rejection(g, act);
  if (own) return { by, own };
  const rejected = rejection(g, by);
  if (rejected) return { by, rejected };
  const struck = struckDown(g, by);
  if (struck) return { by, struck };
  return { by, why: g.evidence(end.r.id).find((e) => e.source === 'undone')?.label ?? null };
}

/** Propoziția, cu `t` ca șablon (html pe pagină, text simplu în rest) și `link` ca nume al unui act. */
export function repealSentence(act, end, { today, inForce = false, t, link }) {
  const word = agree(act, 'abrogat', 'abrogată');
  const will = plural(act) ? 'vor' : 'va';
  const by = link(end.by);
  if (end.day) {
    const day = dateRo(end.day);
    if (end.day <= today) return t`${agree(act, 'Abrogat', 'Abrogată')} de la ${day} prin ${by}.`;
    return inForce ? t`În vigoare până la ${day}, când ${will} fi ${word} prin ${by}.` : t`${will === 'vor' ? 'Vor' : 'Va'} fi ${word} de la ${day} prin ${by}.`;
  }
  if (end.own) return t`Respinsă de Parlament prin ${link(end.own)}.`;
  const doubt = 'Nu am confirmat că e în vigoare.';
  if (end.rejected) return t`Abrogarea prin ${by} nu mai are efect: Parlamentul a respins ordonanța prin ${link(end.rejected)}. ${doubt}`;
  if (end.struck) return t`Abrogarea prin ${by} nu mai are efect: ${end.by.kind === 'lege' ? 'legea' : 'ordonanța'} a fost declarată neconstituțională prin ${link(end.struck)}. ${doubt}`;
  const it = agree(act, 'îl', 'o');
  if (end.why) return t`${by} ${it} abrogă${/^[,;:]/.test(end.why) ? '' : ' '}${end.why}. ${doubt}`;
  // Poate fi doar pentru o parte (Decretul nr. 199/1955: taxele notarilor), cu o condiție sau întrecută de ce a urmat; datele nu spun care.
  return t`${by} spune că ${it} abrogă, dar nu am confirmat că ${it} abrogă cu totul și că abrogarea se aplică deja.`;
}

/**
 * O relație de abrogare totală, confirmată, dar fără efect (încă sau deloc): ce se spune lângă ea, ca să nu contrazică antetul
 * actului. null la celelalte relații. `row`: continuarea rândului „X abrogă în întregime acest act” (`whole`: „în întregime”
 * rămâne); `note`: propoziția pentru API și MCP, unde relația apare `total` și `confirmed`.
 */
export function repealAside(g, r, { today, link }) {
  if (r.effect !== 'abroga' || r.scope !== 'total' || r.to_id == null || r.target_ambiguous || !g.isConfirmed(r)) return null;
  const act = g.byId(r.to_id);
  const end = act ? repealEnd(g, act, r) : null;
  if (!end) return null;
  const inForce = g.statusView(act, today)?.value === 'in_vigoare';
  const note = () => repealSentence(act, end, { today, inForce, t: plain, link });
  if (end.day) return { whole: true, row: `, de la ${dateRo(end.day)}`, note: note() };
  // Repus în vigoare (Legea nr. 2/1968) sau abrogat abia când se întâmplă ceva: actul e în vigoare, cu dovadă.
  if (inForce) return { whole: true, row: ' (abrogarea nu are efect: actul e în vigoare)', note: `Abrogarea prin ${link(end.by)} nu are efect: ${link(act)} e în vigoare.` };
  if (end.rejected || end.struck) return { whole: true, row: ' (abrogarea nu mai are efect)', note: note() };
  if (end.own) return { whole: true, row: '', note: `${link(act)} a fost respinsă de Parlament prin ${link(end.own)}.` };
  if (end.why) return { whole: false, row: `${/^[,;:]/.test(end.why) ? '' : ' '}${end.why}`, note: note() };
  return { whole: false, row: `, dar nu am confirmat că ${agree(act, 'îl', 'o')} abrogă cu totul și că abrogarea se aplică deja`, note: note() };
}

/**
 * Regulamentul abrogat odată cu ordinul care l-a aprobat (contract §3.3, status_source 'approving_act'): actul din status_by abrogă
 * ordinul, nu numește regulamentul, iar pagina o spune. → { host, by }, `host` null când ordinul nu e la noi; altfel null.
 */
export function repealedWith(g, act) {
  if (act?.status !== 'abrogat' || act.status_source !== 'approving_act') return null;
  const by = g.byId(act.status_by);
  return by ? { host: act.annex_of != null ? g.byId(act.annex_of) : null, by } : null;
}

/** „abrogate de la 1 ianuarie 2016 odată cu Ordinul nr. 951/2008, prin care au fost aprobate: ordinul a fost abrogat prin Ordinul nr. 950/2015” */
export function withApprover(act, { host, by }, { t, link }) {
  const word = agree(act, 'abrogat', 'abrogată');
  const day = act.status_from ? ` de la ${dateRo(act.status_from)}` : '';
  const approved = agreeAll(act, 'a fost aprobat', 'a fost aprobată', 'au fost aprobate');
  const unknown = act.status_from ? '' : '; nu știm din ce zi';
  if (!host) return t`${word}${day} odată cu actul prin care ${approved}, abrogat prin ${link(by)}${unknown}`;
  const noun = (host.kind_label || 'Actul').split(' ')[0].toLowerCase();
  return t`${word}${day} odată cu ${link(host)}, prin care ${approved}: ${noun} a fost ${agree(host, 'abrogat', 'abrogată')} prin ${link(by)}${unknown}`;
}

/** Șablon de text simplu, pentru API și imagine. */
export const plain = (parts, ...values) => parts.reduce((s, x, i) => s + x + (values[i] ?? ''), '');
