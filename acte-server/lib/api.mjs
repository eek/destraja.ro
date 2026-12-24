// Căutarea și API-ul JSON (contract §10): aceleași forme pentru site (/cauta), MCP-ul Worker-ului și /urmaresc. Pentru MCP
// (ramura mcp-acte) sunt în plus: /api/acte/<slug>/text (textul pe bucăți, cuprinsul, formele), versions și texts în
// /api/acte/<slug>, filtrul incredere= pe /relatii. De trecut în contract la versiunea următoare.

import { parseCitation, ftsQuery } from './cite.mjs';
import { numberNorm } from './norm.mjs';
import { FOOTER_NOTE, portalUrl, dateRo, isIsoDate, gazetteText, todayRo, articlesLeftText, shortCite } from './format.mjs';
import { actUrl, robotsFor, blockAnchors, tableRows } from './render.mjs';
import { articleElsewhere, articleRange, currentId, innerArticles, itemLabel, labelFromId, oversizedUnits, withHeadings, UNIT_ID } from './textul.mjs';
import { annexGaps, annexNotes, completenessOf } from './anexe.mjs';
import { alsoRejected, plain, repealAside, repealEnd, repealSentence, repealedWith, withApprover } from './abrogari.mjs';

const KIND_WEIGHT = { cod: 6, lege: 5, oug: 5, og: 4, hg: 4, 'decret-lege': 3, 'decizie-ccr': 3 };
const KIND_RE = /^[a-z0-9-]{1,40}$/;
const VERSIONS_MAX = 400;
const RELATIONS_SCAN = 20000;

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const mo = (a) => (a.mo_number == null && !a.mo_date && !a.mo_part ? null : { part: a.mo_part, number: a.mo_number, bis: !!a.mo_bis, date: a.mo_date });
export const actRef = (a) => (a ? { act_id: a.slug, cite: a.cite, title: a.title, kind: a.kind, kind_label: a.kind_label, year: a.year, url: actUrl(a) } : null);

function resultOf(g, a, match) {
  const numbers = g.jointNumbers(a);
  return {
    act_id: a.slug, cite: a.cite, title: a.title, kind: a.kind, kind_label: a.kind_label, year: a.year, mo: mo(a), status: g.statusShown(a) || 'necunoscut',
    portal_ids: g.portalIds(a.id), match, minor: !!a.minor, url: actUrl(a),
    // Un ordin comun găsit după numărul altei instituții decât cel din `cite`: toate numerele lui.
    ...(numbers ? { numbers } : {}),
  };
}

/** La un act încorporat: actul în care a intrat modificarea lui, sau null când nu știm care. `by` îl are și el, dar nu e cauza. */
const into = (v) => (v?.value === 'incorporat' ? { incorporated_into: actRef(v.into) } : {});

function statusJson(g, act, today = todayRo()) {
  const v = g.statusView(act, today);
  // v1.14: o abrogare publicată, dar fără efect, încă sau deloc. `repealed_from`: { by, from }, ziua care vine; `note`: ce spunem despre ea.
  const end = !v || v.value === 'in_vigoare' ? repealEnd(g, act) : null;
  const ahead = end && (end.day || !v)
    ? { ...(end.day ? { repealed_from: { by: actRef(end.by), from: end.day } } : {}), note: repealSentence(act, end, { today, inForce: !!v, t: plain, link: shortCite }) }
    : {};
  if (!v) return { value: 'necunoscut', source: null, by: null, from: null, confirmed: false, ...ahead };
  if (v.follows) return { value: 'urmeaza_ordonanta', source: act.status_source === 'decree' ? 'decree' : 'ordinance', by: actRef(v.follows), from: act.status_from, confirmed: true, ordinance_status: v.inner || 'necunoscut', ...into(g.statusView(v.follows)) };
  // La „în vigoare”, status_from și status_by sunt ale ultimei dovezi, nu ale intrării în vigoare (act.in_force_from).
  const evidence = v.value === 'in_vigoare';
  const rejected = alsoRejected(g, act, { today, t: plain, link: shortCite });
  // Regulamentul abrogat odată cu ordinul care l-a aprobat: `with`, ordinul (null când nu e la noi); `note`, propoziția de pe pagină.
  const fell = v.value === 'abrogat' ? repealedWith(g, act) : null;
  const withOrder = fell ? { with: actRef(fell.host), note: `${withApprover(act, fell, { t: plain, link: shortCite }).replace(/^./, (c) => c.toUpperCase())}.` } : {};
  return { value: v.value, source: act.status_source, by: act.status_by && !evidence ? actRef(g.byId(act.status_by)) : null, from: evidence ? null : act.status_from, confirmed: true, ...into(v), ...ahead, ...withOrder, ...(rejected ? { note: rejected } : {}) };
}

/** Ce a mai rămas dintr-un act din care aproape toate articolele au fost abrogate, ca pe pagina lui; altfel null. */
function articlesLeftJson(g, act, today) {
  const a = g.articlesLeft(act, today);
  return a ? { total: a.total, repealed: a.total - a.left.length, left: a.left, since: a.since, note: articlesLeftText(a) } : null;
}

/** Căutarea din §10.1. params: { q, tip, de_la, pana_la, toate, limit } (șiruri, din query). */
export function search(g, params) {
  const q = String(params.q || '').trim();
  if (!q) throw new ApiError(400, 'bad_request', 'Lipsește interogarea (q).');
  if (q.length > 200) throw new ApiError(400, 'bad_request', 'Interogarea e prea lungă (cel mult 200 de caractere).');
  const limit = Math.min(50, Math.max(1, Number(params.limit) || 20));
  const all = params.toate === '1' || params.toate === 'true';
  const kinds = params.tip ? String(params.tip).split(',').filter((k) => KIND_RE.test(k)) : null;
  const from = /^\d{4}$/.test(params.de_la || '') ? Number(params.de_la) : null;
  const to = /^\d{4}$/.test(params.pana_la || '') ? Number(params.pana_la) : null;
  const okKind = (a) => !kinds || kinds.includes(a.kind);
  const okYear = (a) => (from == null || (a.year ?? 0) >= from) && (to == null || (a.year ?? 9999) <= to);

  const seen = new Set();
  const results = [];
  const citation = parseCitation(q);
  let citeOut = null;
  if (citation?.portalId) {
    const a = g.byPortalId(citation.portalId);
    citeOut = { portal_id: citation.portalId };
    if (a) {
      seen.add(a.id);
      results.push(resultOf(g, a, 'exact'));
    }
  } else if (citation) {
    citeOut = { kind: citation.kind, number: citation.number, year: citation.year };
    const nn = numberNorm(citation.number);
    const kindsToTry = citation.kind ? [citation.kind, ...(citation.kind === 'og' ? ['oug'] : []), ...(citation.kind === 'hg' ? ['hotarare'] : [])] : ['lege', 'oug', 'og', 'hg', 'decret', 'decizie-ccr', 'ordin'];
    for (const k of kindsToTry) {
      for (const r of g.q.cite.all(k, nn, citation.year, citation.year)) {
        if (seen.has(r.id)) continue;
        const a = g.byId(r.id);
        if (!a || !okKind(a) || !okYear(a)) continue;
        seen.add(a.id);
        results.push(resultOf(g, a, 'exact'));
      }
    }
  }
  // Numele unui cod sau alt alias exact („codul fiscal”).
  const aliasSlug = q.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (aliasSlug) {
    const r = g.resolve(aliasSlug);
    if (r && !seen.has(r.act.id) && okKind(r.act) && okYear(r.act)) {
      seen.add(r.act.id);
      results.unshift(resultOf(g, r.act, 'exact'));
    }
  }

  const fq = ftsQuery(q);
  if (fq && results.length < limit) {
    let rows = [];
    try {
      rows = g.q.fts.all(fq, all ? 1 : 0, from, from, to, to);
    } catch {
      rows = [];
    }
    const ranked = rows
      .map((r) => ({ r, a: g.byId(r.id) }))
      .filter(({ a }) => a && !seen.has(a.id) && okKind(a))
      .map(({ r, a }) => ({ a, score: -r.score + (KIND_WEIGHT[a.kind] || 1) + (a.status === 'abrogat' ? -1 : 0) + Math.log1p(r.incoming) * 0.5 }))
      .sort((x, y) => y.score - x.score);
    for (const { a } of ranked) {
      if (results.length >= limit + 1) break;
      results.push(resultOf(g, a, 'title'));
    }
  }
  const more = results.length > limit;
  return { generation: g.generation, data_date: g.dataDate, q, citation: citeOut, results: results.slice(0, limit), more };
}

function textOf(g, act, unitIds, at) {
  if (act.text_policy === 'link_only') return null;
  let form = null;
  let docHash = null;
  if (at) {
    const v = g.versionAt(act.id, at);
    if (v) {
      form = { kind: 'consolidated', form_id: v.form_id, valid_from: v.valid_from };
      docHash = v.doc;
    }
  }
  if (!docHash) {
    const t = g.texts(act.id)[0];
    if (!t) return null;
    form = { kind: 'published', form_id: null, valid_from: null };
    docHash = t.doc;
  }
  const doc = g.doc(docHash);
  const want = new Set(unitIds);
  const units = [];
  const path = [];
  let chars = 0;
  let truncated = false;
  for (const it of doc.items || []) {
    if (it.k === 'h') {
      path.length = Math.max(0, (it.level || 1) - 1);
      path.push(`${it.label}${it.title ? ` ${it.title}` : ''}`);
      continue;
    }
    if (it.k !== 'u' || !it.u) continue;
    const top = it.u.id;
    for (const id of want) {
      if (id !== top && !id.startsWith(`${top}/`)) continue;
      const hit = locate(it.u, id, top);
      const text = flatten(hit.u);
      if (chars + text.length > 30000) {
        truncated = true;
        continue;
      }
      chars += text.length;
      units.push({ id: hit.id, ...(hit.within ? { within: hit.within } : {}), label: hit.u.label || subLabel(hit.id), path: path.filter(Boolean), text });
    }
  }
  const found = new Set(units.flatMap((u) => [u.id, u.within].filter(Boolean)));
  return {
    form,
    label: form.kind === 'consolidated' ? `Formă consolidată informativă a Portalului Legislativ, datată ${form.valid_from}.` : 'Forma publicată în Monitorul Oficial, după Portalul Legislativ.',
    units,
    missing: [...want].filter((id) => !found.has(id) && !truncated),
    truncated,
  };
}

function findChild(u, id) {
  for (const c of u.children || []) {
    if (c.id === id) return c;
    if (id.startsWith(`${c.id}/`)) return findChild(c, id);
  }
  return null;
}

const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
const roman = (n) => ROMAN.reduce((out, [v, r]) => { while (n >= v) { out += r; n -= v; } return out; }, '');

/**
 * „art-291/alin-2/lit-a” → „Art. 291 alin. (2) lit. a)”; „titlul-4/pct-12” → „Titlul IV pct. 12”. `partea-11` e un titlu sau
 * un capitol care își numerotează articolele din nou: cum se numește spune doar eticheta lui, `label` („Titlul XI”).
 */
export function subLabel(id, label = null) {
  const words = id.split('/').map((seg, i) => {
    if (i === 0 && label && /^partea-/.test(seg)) return /^\p{L}+\s+(?:a\s+)?(?:[IVXLCDM]+|\d+)(?:-a)?(?:\^\d+)?(?![\p{L}\d])/iu.exec(label)?.[0] ?? label;
    const m = /^([a-z]+)-(.+)$/.exec(seg);
    if (!m) return seg;
    const [, k, v] = m;
    if (k === 'art') return v === 'unic' ? 'articolul unic' : `art. ${v}`;
    if (k === 'alin') return `alin. (${v})`;
    if (k === 'lit') return `lit. ${v})`;
    if (k === 'pct') return `pct. ${v}`;
    if (k === 'teza') return `teza a ${v}-a`;
    if (k === 'anexa') return `anexa nr. ${v}`;
    if (['titlul', 'capitolul', 'sectiunea', 'partea'].includes(k)) return `${k === 'sectiunea' ? 'secțiunea' : k} ${/^\d+$/.test(v) ? roman(Number(v)) : v}`;
    return seg;
  });
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Alineatul sau litera `id` tăiate din blocurile unei unități care nu le are ca unități separate (faza 1: text pe
 *  articole), după aceleași ancore ca pagina: „(2) …” începe alineatul 2, „a) …” litera a. Alineatul ține până la
 *  următorul alineat, litera până la următoarea ancoră, articolul unei anexe (`anexa-1/art-3`) până la următorul articol. */
function sliceBlocks(node, nodeId, id, label) {
  const blocks = node.blocks || [];
  if (/^anexa[^/]*\/art-[^/]+$/.test(id)) {
    const at = innerArticles(nodeId, blocks);
    const from = at.indexOf(id);
    const next = at.findIndex((x, k) => k > from && x);
    return from < 0 ? null : { id, label: subLabel(id), blocks: blocks.slice(from, next < 0 ? undefined : next) };
  }
  const anchors = blockAnchors(nodeId, blocks);
  const i = anchors.indexOf(id);
  if (i < 0) return null;
  const isAlin = /\/alin-[^/]+$/.test(id);
  let j = i + 1;
  while (j < blocks.length && !(anchors[j] && (!isAlin || /\/alin-[^/]+$/.test(anchors[j])))) j++;
  return { id, label: subLabel(id, label), blocks: blocks.slice(i, j) };
}

/**
 * Unitatea `id` din unitatea de sus `u` (cu id-ul `topId`): copilul structurat, altfel bucata din blocuri, altfel cea
 * mai mică unitate găsită care o conține, cu `within: id`. Un articol care există nu e niciodată „lipsă” doar pentru
 * că alineatele lui nu sunt separate în copia noastră.
 */
function locate(u, id, topId = u.id) {
  if (id === topId) return { u, id };
  let node = u;
  let nodeId = topId;
  for (;;) {
    const next = (node.children || []).find((c) => c.id === id || id.startsWith(`${c.id}/`));
    if (!next) break;
    node = next;
    nodeId = next.id;
    if (nodeId === id) return { u: node, id };
  }
  const segs = id.split('/');
  for (let n = segs.length; n > nodeId.split('/').length; n--) {
    const cand = segs.slice(0, n).join('/');
    const part = sliceBlocks(node, nodeId, cand, /^partea-\d+$/.test(topId) ? u.label : null);
    if (part) return n === segs.length ? { u: part, id } : { u: part, id: cand, within: id };
  }
  return { u: node, id: nodeId, within: id };
}

/** Un bloc ca text simplu: tabelele pe rânduri cu „ | ”, schemele desenate (`pre`) cu spațiile lor, ce lipsește din copie spus ca atare. */
function blockText(b) {
  if (b.t === 'missing') return `[Lipsește din copia noastră (${b.what || 'conținut'})${b.text ? `: ${b.text}` : ''}${Array.isArray(b.links) && b.links.length ? `; pe Portalul Legislativ: ${b.links.slice(0, 5).join(' ')}` : ''}]`;
  if (b.t === 'table' && Array.isArray(b.rows)) return tableRows(b).map((r) => r.map((c) => c.text).join(' | ')).join('\n');
  return b.text ?? '';
}

function flatten(u) {
  const parts = [];
  const walk = (x) => {
    if (x.label && x !== u) parts.push(x.label);
    for (const b of x.blocks || []) parts.push(blockText(b));
    for (const c of x.children || []) walk(c);
  };
  walk(u);
  return parts.filter(Boolean).join('\n');
}

/** §10.2: actul, fără sau cu unități de text. */
export function actJson(g, act, params = {}, today = todayRo()) {
  const st = g.confirmedStats(act.id);
  const latest = act.latest_form_id ? g.version(act.latest_form_id) : null;
  const cur = act.text_policy === 'link_only' ? null : g.currentText(act, today);
  const pending = latest ? g.includes(latest.form_id).filter((i) => i.state !== 'confirmed').map((i) => ({ act_id: g.byId(i.amending_id)?.slug ?? null, cite: i.amending_cite, state: i.state })) : [];
  const nums = act.number_raw ?? null;
  const versions = g.versions(act.id);
  let text = null;
  if (params.unitati) {
    const ids = String(params.unitati).split(',').map((s) => s.trim()).filter((s) => UNIT_ID.test(s)).slice(0, 20);
    if (params.la && !isIsoDate(params.la)) throw new ApiError(400, 'bad_request', 'Data (la) trebuie scrisă AAAA-LL-ZZ.');
    text = ids.length ? textOf(g, act, ids, params.la || null) : null;
  }
  return {
    generation: g.generation,
    data_date: g.dataDate,
    act: {
      act_id: act.slug, cite: act.cite, title: act.title, kind: act.kind, kind_label: act.kind_label, issuers: act.issuers, number: nums, year: act.year,
      // Actele semnate de mai multe instituții: câte un număr de la fiecare, primul e al lui `cite`; null la celelalte.
      numbers: g.jointNumbers(act),
      act_date: act.act_date, mo: mo(act), in_force_from: act.in_force_from, in_force_source: act.in_force_source,
      // Doar starea pe care pagina o poate afirma (contract §3.4, v1.6); altfel „necunoscut”. O lege de aprobare dă
      // „urmeaza_ordonanta”, cu ordonanța în `by` și starea ei (după regulile ordonanței) în `ordinance_status`.
      status: statusJson(g, act, today),
      // Starea nu spune tot când din act a rămas un articol: câte au fost abrogate și care au rămas, în forma din `since`.
      articles_left: articlesLeftJson(g, act, today),
      contested: g.contested.acts.has(act.slug),
      portal_ids: g.portalIds(act.id), portal_url: act.portal_id ? portalUrl(act.portal_id) : null, url: actUrl(act), text_policy: act.text_policy,
      indexable: robotsFor(act).startsWith('index'), code_name: act.code_name, code_of: act.code_of ? actRef(g.byId(act.code_of)) : null, code_body: actRef(g.codeBodyOf(act.id)),
      // Anexă publicată ca act separat (contract v1.7): actul care o aprobă, și invers, anexele lui.
      annex_of: act.annex_of ? actRef(g.byId(act.annex_of)) : null, annexes: g.annexesOf(act.id).map(actRef), flags: act.flags,
    },
    // Doar relațiile confirmate; null cât timp generația nu are încă încrederea pe relații.
    stats: st.verified
      ? {
          confirmed_only: true, changes: st.changes, changes_oug: st.changes_oug, changes_lege: st.changes_lege, changes_og: st.changes_og, changes_other: st.changes_other,
          last_change: st.last_change, years: st.years, last_change_by: st.last_change_by ? actRef(g.byId(st.last_change_by)) : null, unconfirmed_relations: st.unconfirmed,
        }
      : null,
    latest_form: latest ? { form_id: latest.form_id, valid_from: latest.valid_from, integrated: latest.integrated, has_text: !!latest.doc, pending } : null,
    // Textul de pe pagina actului și al MCP-ului, cu modificările confirmate care pot lipsi din el.
    current_text: cur ? { kind: cur.kind, form_id: cur.form?.form_id ?? null, since: cur.since, changes_after: changesJson(g, act, cur.since), missed_form: missedForm(g, act, cur) } : null,
    publications: g.publications(act.id).filter((p) => p.kind !== 'original').map((p) => ({ portal_id: p.portal_id, kind: p.kind, era: p.era, mo: mo(p) })),
    relations: g.relationCounts(act.id),
    // Pentru MCP (ramura mcp-acte): formele consolidate (cele mai noi întâi) și textele publicate, pentru MCP (get_act, get_act_text).
    versions_total: versions.length,
    versions: versions.slice(0, VERSIONS_MAX).map((v) => ({ form_id: v.form_id, valid_from: v.valid_from, integrated: v.integrated, has_text: !!v.doc })),
    texts: act.text_policy === 'link_only' ? [] : g.texts(act.id).map((t) => ({ era: t.era, portal_id: t.portal_id, chars: t.chars, units: t.units, origin: t.origin })),
    text,
    labels: { text: act.text_policy === 'link_only' ? 'Textul conține date personale și nu e copiat.' : 'Forma publicată în Monitorul Oficial, după Portalul Legislativ.' },
    notice: FOOTER_NOTE,
  };
}

/** §10.3: legăturile, paginate cu cursor. */
export function relationsJson(g, act, params = {}) {
  const dir = params.dir === 'out' ? 'out' : 'in';
  const limit = Math.min(100, Math.max(1, Number(params.limit) || 50));
  const effect = params.efect && /^[a-z_]{2,30}$/.test(params.efect) ? params.efect : null;
  const since = params.din && isIsoDate(params.din) ? params.din : null;
  let cursor = null;
  if (params.cursor) {
    try {
      cursor = Buffer.from(String(params.cursor), 'base64url').toString('utf8');
    } catch {
      throw new ApiError(400, 'bad_request', 'Cursor invalid.');
    }
  }
  // Pentru MCP: incredere=confirmat | neconfirmat filtrează după încrederea efectivă (cu lista contestată), deci în JS, pe loturi.
  const want = params.incredere === 'confirmat' ? true : params.incredere === 'neconfirmat' ? false : null;
  let rows;
  if (want === null) rows = g.relations(act.id, dir, { effect, since, cursor, limit: limit + 1 });
  else {
    rows = [];
    let cur = cursor;
    for (let scanned = 0; rows.length <= limit && scanned < RELATIONS_SCAN; ) {
      const batch = g.relations(act.id, dir, { effect, since, cursor: cur, limit: 500 });
      scanned += batch.length;
      for (const r of batch) if (g.isConfirmed(r) === want && rows.length <= limit) rows.push(r);
      if (batch.length < 500) break;
      const lastRow = batch[batch.length - 1];
      cur = `${lastRow.published_on || ''}|${lastRow.id}`;
    }
  }
  const aside = (r) => repealAside(g, r, { today: todayRo(), link: shortCite });
  const items = rows.slice(0, limit).map((r) => {
    const other = dir === 'in' ? g.byId(r.from_id) : r.to_id != null && !r.target_ambiguous ? g.byId(r.to_id) : null;
    const confidence = g.confidence(r);
    let sources = [];
    try {
      sources = JSON.parse(r.evidence_sources || '[]');
    } catch {}
    return {
      relation_id: r.id, effect: r.effect, scope: r.scope, confidence: confidence || 'neconfirmat', confirmed: confidence === 'confirmed', evidence_sources: sources,
      target_ambiguous: !!r.target_ambiguous, units: r.units, units_raw: r.units_raw, act: actRef(other), cite: other?.cite ?? r.to_cite,
      published_on: r.published_on, effective_on: r.effective_on, via: r.via_id ? actRef(g.byId(r.via_id)) : null,
      evidence: g.evidence(r.id).map((e) => ({ source: e.source, label: e.label })),
      // Abrogarea scrisă în act e confirmată, dar poate să nu aibă efect: aceeași propoziție ca în antetul actului abrogat.
      ...(confidence === 'confirmed' && aside(r) ? { note: aside(r).note } : {}),
    };
  });
  const last = rows[limit - 1];
  const next = rows.length > limit && last ? Buffer.from(`${last.published_on || ''}|${last.id}`).toString('base64url') : null;
  return { generation: g.generation, data_date: g.dataDate, act_id: act.slug, dir, confidence_filter: want === null ? null : want ? 'confirmat' : 'neconfirmat', items, next_cursor: next };
}

// ---------------------------------------------------------------- textul pe bucăți (pentru MCP get_act_text)

const TEXT_DEFAULT = 15000;
const TEXT_MAX = 30000;
const TOC_MAX = 3000;
/** Textul publicat dintr-o eră (0 = publicarea inițială, 1, 2… = republicările). */
function publishedForm(g, act, era) {
  const t = g.texts(act.id).find((x) => x.era === era);
  if (!t) return null;
  const pub = g.publicationOf(act, t);
  const where = pub ? gazetteText(pub) : 'Monitorul Oficial';
  return {
    hash: t.doc,
    since: t.era ? pub?.mo_date ?? null : null,
    form: { kind: t.era ? 'republished' : 'published', form_id: null, valid_from: null, era: t.era, portal_id: t.portal_id, origin: t.origin },
    label: t.era ? `Forma republicată în ${where}, după Portalul Legislativ (fără modificările de după republicare).` : `Forma publicată în ${where}, după Portalul Legislativ.`,
  };
}

function consolidatedForm(v) {
  return {
    hash: v.doc,
    since: v.valid_from,
    form: { kind: 'consolidated', form_id: v.form_id, valid_from: v.valid_from, era: v.era, integrated: v.integrated },
    label: `Formă consolidată informativă a Portalului Legislativ, aplicabilă de la ${dateRo(v.valid_from)}.`,
  };
}

/** Forma consolidată de pe portal, mai nouă decât textul arătat, pe care copia noastră nu o are întreagă; altfel null. */
// `text_url`: ce avem noi din ea, când are articole; altfel e doar numele actului.
const missedForm = (g, act, cur) =>
  cur?.partial ? { form_id: cur.partial.form_id, valid_from: cur.partial.valid_from, url: portalUrl(cur.partial.form_id), ...(g.hasArticles(cur.partial) ? { text_url: actUrl(act, `/forma/${cur.partial.valid_from}`) } : {}) } : null;

/** Forma cerută: ultima (implicit: textul de azi, același ca pe pagina actului), publicata, r<era>, o dată, v<formId>. */
function pickForm(g, act, forma, today) {
  if (forma === 'ultima') {
    const cur = g.currentText(act, today);
    const out = cur && (cur.form ? consolidatedForm(cur.form) : publishedForm(g, act, cur.text.era));
    if (out) {
      const newer = g.versions(act.id).find((x) => x.doc && x.valid_from && x.valid_from > today);
      if (newer) out.newer = { form_id: newer.form_id, valid_from: newer.valid_from };
      out.missed = missedForm(g, act, cur);
    }
    return out;
  }
  if (forma === 'publicata') return publishedForm(g, act, 0) || publishedForm(g, act, g.texts(act.id)[0]?.era ?? 0);
  let m;
  if ((m = /^r(\d{1,2})$/.exec(forma))) {
    const out = publishedForm(g, act, Number(m[1]));
    if (!out) throw new ApiError(404, 'not_found', `Nu avem textul republicării ${m[1]} pentru ${act.cite}.`);
    return out;
  }
  if (isIsoDate(forma)) {
    const v = g.versionAt(act.id, forma);
    if (!v) throw new ApiError(404, 'not_found', `Nu avem o formă consolidată a actului ${act.cite} aplicabilă la ${forma}.`);
    return consolidatedForm(v);
  }
  if ((m = /^v(\d{1,9})$/.exec(forma))) {
    const v = g.version(Number(m[1]));
    if (!v || v.act_id !== act.id) throw new ApiError(404, 'not_found', `Forma v${m[1]} nu e a actului ${act.cite}.`);
    if (!v.doc) throw new ApiError(404, 'not_found', `Textul formei v${m[1]} nu e preluat încă de pe Portalul Legislativ.`);
    return consolidatedForm(v);
  }
  throw new ApiError(400, 'bad_request', 'forma: ultima, publicata, r<număr>, AAAA-LL-ZZ sau v<id>.');
}

/** Modificările confirmate publicate după data unui text (toate, după un text publicat inițial): pot lipsi din el. */
const changesJson = (g, act, since) => g.changesAfter(act.id, since).slice(0, 10).map((r) => ({ act: actRef(g.byId(r.from_id)), effect: r.effect, published_on: r.published_on, effective_on: r.effective_on }));

const unitText = (u) => [u.title, flatten(u)].filter(Boolean).join('\n');

/**
 * GET /api/acte/<slug>/text?forma=&unitati=&de_la=&max=&cuprins=1.
 * Textul unui act. Unele acte sunt doar un înveliș: legea care adoptă un cod (Legea nr. 53/2003 → Codul muncii) și
 * actul care aprobă o anexă publicată ca act separat (HG nr. 1/2016 → Normele metodologice ale Codului fiscal) au de
 * obicei doar preambulul. Când învelișul nu are unitățile cerute (sau are cel mult preambulul și un articol), răspundem
 * cu textul codului ori al singurei anexe cu text, cu `asked_for` (actul cerut) și `text_note`, ca „Legea 227/2015
 * art. 291” să ducă la art. 291 din Codul fiscal. Mai multe anexe: textul propriu, cu lista lor în `annexes`.
 */
export function textJson(g, act, params = {}, today = todayRo()) {
  const own = actTextJson(g, act, params, today);
  const asked = String(params.unitati || '').split(',').filter(Boolean);
  const thin = own.available === false || (own.total_units ?? 0) <= 2;
  const lacking = asked.length ? (own.missing?.length ?? 0) > 0 && thin : thin;
  const served = (other, note, extra = {}) => {
    const t = actTextJson(g, other, params, today);
    return t.available === false ? null : { ...t, asked_for: actRef(act), text_note: note, ...extra };
  };
  const body = g.codeBodyOf(act.id);
  if (body && body.id !== act.id) {
    if (!lacking) return own;
    return served(body, `${act.cite} adoptă ${body.code_name || body.cite}; textul de mai jos e al codului (${body.cite}).`) || own;
  }
  const annexes = g.annexesOf(act.id);
  if (!annexes.length) return own;
  const list = annexes.map(actRef);
  const withText = annexes.filter((a) => a.has_text);
  if (lacking && withText.length === 1) {
    const one = served(withText[0], `Anexa la ${act.cite} e publicată ca act separat; textul de mai jos e al anexei (${withText[0].cite}).`, { annexes: list });
    if (one) return one;
  }
  return { ...own, annexes: list, ...(thin ? { text_note: `Anexele la ${act.cite} sunt publicate ca acte separate: ${annexes.map((a) => a.cite).join('; ')}.` } : {}) };
}

function actTextJson(g, act, params = {}, today = todayRo()) {
  const base = { generation: g.generation, data_date: g.dataDate, act: actRef(act), status: statusJson(g, act, today), articles_left: articlesLeftJson(g, act, today), portal_url: act.portal_id ? portalUrl(act.portal_id) : null, notice: FOOTER_NOTE };
  if (act.text_policy === 'link_only') return { ...base, available: false, reason: 'link_only', message: 'Textul conține date personale și nu îl copiem; e pe Portalul Legislativ.' };
  const forma = String(params.forma || 'ultima');
  const max = Math.min(TEXT_MAX, Math.max(1000, Number(params.max) || TEXT_DEFAULT));
  const picked = pickForm(g, act, forma, today);
  if (!picked) {
    const large = (act.flags || []).includes('too_large');
    return { ...base, available: false, reason: large ? 'too_large' : 'no_text', message: large ? 'Textul e prea mare ca să-l copiem; e pe Portalul Legislativ.' : 'Nu avem încă textul acestui act; vezi Portalul Legislativ.' };
  }
  const doc = g.docShallow(picked.hash);
  const items = withHeadings(doc.items || []);
  // Unitățile de vârf, în ordine, cu calea titlurilor deasupra lor.
  const units = [];
  const toc = [];
  const headings = []; // cuprinsul scurt: titlurile, cu prima lor unitate (de unde se poate citi), și anexele
  const path = [];
  items.forEach((it, i) => {
    if (it.k === 'h') {
      path.length = it.level - 1;
      path.push(`${it.label}${it.title ? ` ${it.title}` : ''}`);
      let j = i + 1;
      while (j < items.length && !(items[j].k === 'h' && items[j].level <= it.level)) j++;
      const under = items.slice(i + 1, j);
      const articles = articleRange(under);
      const first = under.find((x) => x.k === 'u');
      toc.push({ heading: path[path.length - 1], level: it.level, ...(articles ? { articles } : {}) });
      headings.push({ ...toc.at(-1), ...(first ? { id: first.u?.id || first.id } : {}) });
      return;
    }
    const id = it.k === 'u' ? it.u?.id || it.id : null;
    if (!id) return;
    units.push({ it, id, path: path.filter(Boolean) });
    toc.push({ id, label: itemLabel(it), chars: it.u ? JSON.stringify(it.u).length : it.n || 0 });
    if (!/^art-/.test(id)) headings.push(toc.at(-1));
  });
  const gaps = annexGaps(g, act, items, doc.completeness);
  const out = {
    ...base,
    available: true,
    form: picked.form,
    label: picked.label,
    newer_form: picked.newer || null,
    missed_form: picked.missed || null,
    changes_after_form: changesJson(g, act, picked.since),
    pending: picked.form.kind === 'consolidated' ? g.includes(picked.form.form_id).filter((i) => i.state !== 'confirmed').map((i) => ({ act_id: g.byId(i.amending_id)?.slug ?? null, cite: i.amending_cite, state: i.state })) : [],
    completeness: completenessOf(doc.completeness, annexNotes(gaps, base.portal_url)),
    // Anexele care în textul acesta sunt doar o legătură: actul din arhivă care le are textul, sau null.
    ...(gaps.stubs.length ? { annexes_elsewhere: gaps.stubs.map((s) => ({ id: s.id, label: s.name, act: actRef(s.doc) })) } : {}),
    total_units: units.length,
  };
  if (params.cuprins === '1' || params.cuprins === 'true') {
    // Un cuprins mai lung decât s-a cerut rămâne cu titlurile, fiecare cu articolele lui („art. 7–12”); fără titluri, se taie.
    const list = params.max && JSON.stringify(toc).length > max && toc.some((x) => x.heading) ? headings : toc;
    let chars = 0;
    const fits = list.slice(0, TOC_MAX).filter((x) => !params.max || (chars += JSON.stringify(x).length + 1) <= max);
    return { ...out, toc: fits, ...(list !== toc ? { toc_headings_only: true } : {}), toc_truncated: fits.length < list.length };
  }
  const resolve = (x) => g.unit(x.it);
  if (params.unitati) {
    const ids = [...new Set(String(params.unitati).split(',').map((s) => s.trim()).filter((s) => UNIT_ID.test(s)))].slice(0, 20);
    const got = [];
    let chars = 0;
    let truncated = false;
    // Punctele numerotate din nou în fiecare titlu au id-uri calificate (titlul-4/pct-12, contract §4.3 v1.7): „pct-12”
    // fără titlu e luat când un singur titlu îl are; altfel spunem în `ambiguous` între care să aleagă.
    const ambiguous = {};
    const answered = new Set();
    const topOf = (asked) => {
      const id = currentId(items, asked); // „anexa” de dinainte, când anexele au acum numere
      const exact = units.find((x) => x.id === id || id.startsWith(`${x.id}/`));
      if (exact) return { top: exact, id };
      const [head, ...rest] = id.split('/');
      const tail = rest.length ? `/${rest.join('/')}` : '';
      const many = units.filter((x) => x.id.endsWith(`/${head}`));
      if (many.length === 1) return { top: many[0], id: `${many[0].id}${tail}` };
      if (many.length > 1) ambiguous[id] = many.slice(0, 12).map((x) => `${x.id}${tail}`);
      return null;
    };
    const elsewhere = {}; // articolele cerute pe care actul nu le are, dar care sunt scrise într-o unitate a lui
    let loaded = null;
    for (const asked of ids) {
      let hit = topOf(asked);
      if (!hit && !ambiguous[asked]) {
        const { list, own } = articleElsewhere((loaded ??= g.resolveItems(items)), asked);
        if (own) hit = topOf(own.id);
        else if (list.length) elsewhere[asked] = list.map(({ id, unit, label }) => ({ id, unit, label }));
      }
      if (!hit) continue;
      const loc = locate(resolve(hit.top), hit.id, hit.top.id);
      const { top } = hit;
      const { u, id } = loc;
      if (got.some((x) => x.id === id)) {
        answered.add(asked); // aceeași unitate, cerută a doua oară (art-1 și art-1/alin-9 care nu e separat)
        continue;
      }
      const text = unitText(u);
      if (chars + text.length > max && got.length) {
        truncated = true;
        continue;
      }
      chars += text.length;
      answered.add(asked);
      got.push({ id, ...(loc.within ? { within: loc.within } : {}), label: u.label || (id.includes('/') ? subLabel(id) : labelFromId(id)), path: top.path, text: text.length > max ? `${text.slice(0, max)} […]` : text, ...(text.length > max ? { text_truncated: true } : {}) });
    }
    const missing = ids.filter((id) => !truncated && !answered.has(id));
    // Un articol pe care nu îl găsim poate fi lipit într-o unitate uriașă: atunci nu putem spune că nu există.
    const glued = missing.length ? oversizedUnits(items) : [];
    return { ...out, units: got, missing, ...(glued.length ? { oversized_units: glued } : {}), ...(Object.keys(ambiguous).length ? { ambiguous } : {}), ...(Object.keys(elsewhere).length ? { elsewhere } : {}), truncated, next_unit: null };
  }
  let start = 0;
  if (params.de_la) {
    const from = String(params.de_la);
    start = units.findIndex((x) => x.id === from);
    if (start < 0) throw new ApiError(400, 'bad_request', `Unitatea ${from.slice(0, 80)} nu există în această formă${oversizedUnits(items).length ? ' ca parte separată' : ''}.`);
  }
  const got = [];
  let chars = 0;
  let i = start;
  for (; i < units.length; i++) {
    const x = units[i];
    const u = resolve(x);
    const text = unitText(u);
    if (got.length && chars + text.length > max) break;
    const cut = text.length > max;
    got.push({ id: x.id, label: u.label || labelFromId(x.id), path: x.path, text: cut ? `${text.slice(0, max)} […]` : text, ...(cut ? { text_truncated: true } : {}) });
    chars += Math.min(text.length, max);
    if (cut) {
      i++;
      break;
    }
  }
  return { ...out, units: got, position: start + 1, next_unit: i < units.length ? units[i].id : null };
}
