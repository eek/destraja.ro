// Abrogările care nu dau starea „abrogat” (contract §3.3, v1.15): publicate, dar cu efect de la o zi care vine, sau căzute
// (ordonanța care abroga a fost respinsă ori declarată neconstituțională), sau numai pentru o parte ori cu o condiție.
// Pagina, API-ul, MCP-ul și imaginea spun aceeași propoziție, din repealSentence().

import { agree, dateRo } from './format.mjs';
import { commaBelow } from './norm.mjs';

const isWhole = (g, r, effect) => r.effect === effect && r.units_raw == null && g.isConfirmed(r);

/** Legea care a respins ordonanța întreagă, sau null. */
const rejection = (g, act) => {
  const r = ['og', 'oug'].includes(act.kind) ? g.incoming(act.id).find((x) => isWhole(g, x, 'respinge') && g.byId(x.from_id)?.kind === 'lege') : null;
  return r ? g.byId(r.from_id) : null;
};

const textOf = (u) => [...(u.blocks || []).map((b) => b.text ?? ''), ...(u.children || []).map(textOf)].join(' ');

/**
 * Decizia Curții care a declarat neconstituțional actul întreg, sau null. O relație fără articol nu ajunge: Decizia nr. 923/2009
 * a admis excepția doar pentru o poziție din anexa OUG nr. 13/1998. Cerem propoziția din hotărâre: „constată că Ordonanța … nr. 43/2006
 * …, este neconstituțională”.
 */
function struckDown(g, act) {
  if (!/^\d+$/.test(act.number_norm ?? '')) return null;
  const said = new RegExp(
    `constat[ăa] c[ăa] (?:(?:dispozițiile|prevederile) )?(?:Ordonanț[^.;]{1,40}|Leg(?:ea|ii)) nr\\. ?${act.number_norm}(?:/| din [^/;]{4,20}[ /])${act.year}\\b(?:(?!constat[ăa] c[ăa])[^;]){0,700}? (?:este|sunt) neconstituțional`,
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
export function repealEnd(g, act) {
  const end = g.repealWithoutStatus(act);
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
  const by = link(end.by);
  if (end.day) {
    const day = dateRo(end.day);
    if (end.day <= today) return t`${agree(act, 'Abrogat', 'Abrogată')} de la ${day} prin ${by}.`;
    return inForce ? t`În vigoare până la ${day}, când va fi ${word} prin ${by}.` : t`Va fi ${word} de la ${day} prin ${by}.`;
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

/** Șablon de text simplu, pentru API și imagine. */
export const plain = (parts, ...values) => parts.reduce((s, x, i) => s + x + (values[i] ?? ''), '');
