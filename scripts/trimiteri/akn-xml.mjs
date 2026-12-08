#!/usr/bin/env node
// Layer 3: Generator și validator determinist OASIS Akoma Ntoso 3.0 XML (fără dependențe externe, 0 tokeni LLM).
// Serializează:
//   1. Orice act consolidat/publicat din `.cache/acte/gen-40/` în `<akomaNtoso><act>...</act></akomaNtoso>`,
//      cu FRBRWork / FRBRExpression / FRBRManifestation, <publication>, <lifecycle>, <references>,
//      <proprietary> (metadate corpus + sancțiuni contravenționale + termene procedurale pentru Lean 4),
//      <body> cu ierarhie <article>/<paragraph>/<point>/<item>, <ref href="/akn/ro/..."> inline și <attachments>.
//   2. Orice proiect de lege activ din `data/citari/` în `<akomaNtoso><bill>...</bill></akomaNtoso>`,
//      cu `<analysis><activeModifications><textualMod type="substitution|insertion|repeal">` mapate pe URI-uri AKN țintă.
//   3. Validator XML strict (`validateAknXml`) pentru well-formedness, unicitatea globală a `eId`-urilor și invarianții FRBR.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from 'node:module';
import { openStore } from './store.mjs';
import { aknWorkUri, aknEid, aknRef } from './akn.mjs';
import { parseDocument, isRepealedText } from './doc.mjs';
import { buildActIndex, extractReferences } from './resolver.mjs';
import {
  loadBillMetadata,
  parseAmendingHeader,
  extractInsertedUnitIds,
  RENUMBER_CLAUSE_RE,
} from './lint-bills.mjs';

register('../lib/ts-resolve.mjs', import.meta.url);
const { findRefs, refIds } = await import('../../src/lib/citari.ts');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULT_ACTE_DIR = path.join(ROOT, '.cache/acte');
const DEFAULT_DATA_DIR = path.join(ROOT, 'data');
const DEFAULT_OUT_DIR = path.join(ROOT, 'out/akn');

export const AKN_NS = 'http://docs.oasis-open.org/legaldocml/ns/akn/3.0';
export const STRAJA_NS = 'https://destraja.ro/ns/straja-legi/1.0';

/** Curăță caractere de control interzise în XML 1.0 și escapează entitățile XML. */
export function xmlEscape(s) {
  return String(s ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const cleanXmlId = (s, fallback = 'id') => {
  const c = String(s ?? '')
    .toLowerCase()
    .replace(/\^/g, '-')
    .replace(/[^a-z0-9_.-]+/g, '_')
    .replace(/^[^a-z_]+/, '');
  return c || fallback;
};

/** Creează un allocator de `eId` unic la nivel de document XML. */
function createEidRegistry() {
  const used = new Set();
  return function alloc(candidate) {
    const base = cleanXmlId(candidate, 'el');
    if (!used.has(base)) {
      used.add(base);
      return base;
    }
    let n = 2;
    while (used.has(`${base}_dup${n}`)) n++;
    const unique = `${base}_dup${n}`;
    used.add(unique);
    return unique;
  };
}

/** Extrage intervale de amendă contravențională („amendă de la X lei la Y lei”) dintr-un text românesc. */
export function extractSanctionsFromText(text, unitEid) {
  const out = [];
  const s = String(text ?? '');
  const RE =
    /amend[ăa]\s+(?:contraven[țţ]ional[ăa]\s+)?de\s+la\s+(\d{1,3}(?:\.\d{3})*|\d+)\s*(?:de\s+)?lei\s+(?:la|p[âa]n[ăa]\s+la)\s+(\d{1,3}(?:\.\d{3})*|\d+)\s*(?:de\s+)?lei/giu;
  for (const m of s.matchAll(RE)) {
    const minLei = Number(m[1].replace(/\./g, ''));
    const maxLei = Number(m[2].replace(/\./g, ''));
    if (!Number.isFinite(minLei) || !Number.isFinite(maxLei)) continue;
    // Căutăm o referință internă imediat precedentă („prevăzută la art. X ...”)
    const before = s.slice(Math.max(0, m.index - 180), m.index);
    const refs = findRefs(before).flatMap((r) => refIds(r));
    out.push({
      unitEid,
      minLei,
      maxLei,
      currency: 'RON',
      obligationRef: refs.at(-1) ?? null,
    });
  }
  return out;
}

/** Extrage termene procedurale explicite („în termen de N zile/luni/ani”) pentru formalizare ulterioară. */
export function extractDeadlinesFromText(text, unitEid) {
  const out = [];
  const s = String(text ?? '');
  const RE =
    /[îi]n\s+termen\s+de\s+(?:cel\s+mult\s+|maximum\s+)?(\d{1,3})\s+(?:de\s+)?(zile\s+lucr[ăa]toare|zile\s+calendaristice|zile|luni|ani)(?![\p{L}\p{N}])/giu;
  for (const m of s.matchAll(RE)) {
    const amount = Number(m[1]);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const rawUnit = m[2].toLowerCase().replace(/\s+/g, '_');
    out.push({ unitEid, amount, unit: rawUnit });
  }
  return out;
}

/**
 * Injectează etichete `<ref eId="..." href="...">` în textul unei linii pe baza trimiterilor rezolvate determinist.
 * Garantează că span-urile nu se suprapun și că întregul text rămâne strict valid XML.
 */
function renderInlineTextWithRefs(lineText, actIndex, sourceAct, allocEid, refCounter) {
  const text = String(lineText ?? '');
  if (!text) return '';
  if (!actIndex || !sourceAct) return xmlEscape(text);

  const { refs } = extractReferences(text, actIndex, sourceAct, { allowBareInternal: true });
  if (!refs.length) return xmlEscape(text);

  // Construim span-uri non-suprapuse sortate după poziția de început
  const spans = [];
  let cursor = 0;
  for (const r of refs) {
    if (!r.raw || r.raw.length < 3) continue;
    const idx = text.indexOf(r.raw, cursor);
    if (idx < 0) continue;
    let href = null;
    if (r.kind === 'external' && r.targetAct) {
      const adopting = actIndex.adoptingActOf(r.targetAct);
      const uid = r.unitIds?.[0] ?? null;
      href = aknRef(r.targetAct, uid, adopting).uri;
    } else if (r.kind === 'internal' && r.unitIds?.length) {
      const eid = aknEid(r.unitIds[0]);
      if (eid) href = `#${eid}`;
    }
    if (!href) continue;
    spans.push({ start: idx, end: idx + r.raw.length, raw: r.raw, href });
    cursor = idx + r.raw.length;
  }

  if (!spans.length) return xmlEscape(text);

  let out = '';
  let pos = 0;
  for (const sp of spans) {
    if (sp.start < pos) continue;
    out += xmlEscape(text.slice(pos, sp.start));
    const rid = allocEid(`ref_${++refCounter.n}`);
    out += `<ref eId="${xmlEscape(rid)}" href="${xmlEscape(sp.href)}">${xmlEscape(sp.raw)}</ref>`;
    pos = sp.end;
  }
  out += xmlEscape(text.slice(pos));
  return out;
}

/** Strip prefix numeric/literă al unui sub-nod pentru a separa `<num>` de `<p>`. */
function splitNumAndRest(kind, num, firstLine) {
  const line = String(firstLine ?? '').trim();
  if (kind === 'alin') {
    const m = /^(\(\d{1,3}(?:\^\d+)?\))\s*(.*)$/u.exec(line);
    if (m) return { numLabel: m[1], rest: m[2] };
    return { numLabel: `(${num})`, rest: line };
  }
  if (kind === 'lit') {
    const m = /^([a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?\))\s*(.*)$/iu.exec(line);
    if (m) return { numLabel: m[1], rest: m[2] };
    return { numLabel: `${num})`, rest: line };
  }
  if (kind === 'pct') {
    const m = /^(\d{1,3}(?:\^\d+)?[.)])\s*(.*)$/u.exec(line);
    if (m) return { numLabel: m[1], rest: m[2] };
    return { numLabel: `${num}.`, rest: line };
  }
  return { numLabel: num, rest: line };
}

const NODE_TAG = {
  alin: 'paragraph',
  lit: 'point',
  pct: 'item',
};

/**
 * Serializează un nod din arborele `parseArticleBody` (`alin` -> `<paragraph>`, `lit` -> `<point>`, `pct` -> `<item>`).
 */
function renderSubNode(node, parentPath, indent, ctx) {
  const tag = NODE_TAG[node.kind] ?? 'point';
  const unitPath = `${parentPath}/${node.id}`;
  const eid = ctx.allocEid(aknEid(unitPath) ?? node.id);
  const fullNodeText = ctx.flattenNode(node).join('\n');
  const repealed = isRepealedText(fullNodeText, false);
  const statusAttr = repealed ? ' status="repealed"' : '';

  if (!repealed) {
    ctx.sanctions.push(...extractSanctionsFromText(node.lines.join(' '), eid));
    ctx.deadlines.push(...extractDeadlinesFromText(node.lines.join(' '), eid));
  }

  const { numLabel, rest } = splitNumAndRest(node.kind, node.num, node.lines[0] ?? '');
  const extraLines = node.lines.slice(1);
  const allOwnLines = [rest, ...extraLines].filter((x) => x && x.trim());

  const lines = [];
  lines.push(`${indent}<${tag} eId="${xmlEscape(eid)}"${statusAttr}>`);
  lines.push(`${indent}  <num>${xmlEscape(numLabel)}</num>`);

  if (node.children.length > 0) {
    if (allOwnLines.length > 0) {
      lines.push(`${indent}  <intro>`);
      for (const l of allOwnLines) {
        lines.push(`${indent}    <p>${renderInlineTextWithRefs(l, ctx.actIndex, ctx.sourceAct, ctx.allocEid, ctx.refCounter)}</p>`);
      }
      lines.push(`${indent}  </intro>`);
    }
    for (const ch of node.children) {
      lines.push(renderSubNode(ch, unitPath, `${indent}  `, ctx));
    }
  } else {
    lines.push(`${indent}  <content>`);
    if (allOwnLines.length > 0) {
      for (const l of allOwnLines) {
        lines.push(`${indent}    <p>${renderInlineTextWithRefs(l, ctx.actIndex, ctx.sourceAct, ctx.allocEid, ctx.refCounter)}</p>`);
      }
    } else {
      lines.push(`${indent}    <p/>`);
    }
    lines.push(`${indent}  </content>`);
  }

  lines.push(`${indent}</${tag}>`);
  return lines.join('\n');
}

function renderArticle(unit, pathPrefix, indent, ctx) {
  const fullPath = pathPrefix ? `${pathPrefix}/${unit.localId ?? unit.id}` : unit.id;
  const eid = ctx.allocEid(aknEid(fullPath) ?? unit.id);
  const p = unit.parsed;
  const statusAttr = p.repealed ? ' status="repealed"' : '';
  const lines = [];
  lines.push(`${indent}<article eId="${xmlEscape(eid)}"${statusAttr}>`);
  lines.push(`${indent}  <num>${xmlEscape(unit.label || unit.id)}</num>`);
  if (p.title) {
    lines.push(`${indent}  <heading>${xmlEscape(p.title)}</heading>`);
  }

  const rootLines = p.root.lines.filter((x) => x && x.trim());
  if (!p.repealed && rootLines.length > 0) {
    ctx.sanctions.push(...extractSanctionsFromText(rootLines.join(' '), eid));
    ctx.deadlines.push(...extractDeadlinesFromText(rootLines.join(' '), eid));
  }

  const subCtx = { ...ctx, flattenNode: p.flattenNode };

  if (p.root.children.length > 0) {
    if (rootLines.length > 0) {
      lines.push(`${indent}  <intro>`);
      for (const l of rootLines) {
        lines.push(`${indent}    <p>${renderInlineTextWithRefs(l, ctx.actIndex, ctx.sourceAct, ctx.allocEid, ctx.refCounter)}</p>`);
      }
      lines.push(`${indent}  </intro>`);
    }
    for (const ch of p.root.children) {
      lines.push(renderSubNode(ch, fullPath, `${indent}  `, subCtx));
    }
  } else {
    lines.push(`${indent}  <content>`);
    if (rootLines.length > 0) {
      for (const l of rootLines) {
        lines.push(`${indent}    <p>${renderInlineTextWithRefs(l, ctx.actIndex, ctx.sourceAct, ctx.allocEid, ctx.refCounter)}</p>`);
      }
    } else {
      lines.push(`${indent}    <p/>`);
    }
    lines.push(`${indent}  </content>`);
  }

  lines.push(`${indent}</article>`);
  return lines.join('\n');
}

/**
 * Serializează un act din `gen-40` într-un document complet OASIS Akoma Ntoso 3.0 XML.
 * @returns {{ xml: string, stats: object, workUri: string, expressionUri: string }}
 */
export function actToAknXml(store, actIndex, actOrSlug, { includeRefs = true, dataDate = '2026-12-08' } = {}) {
  const rawAct =
    typeof actOrSlug === 'string'
      ? actIndex.bySlug.get(actOrSlug)
      : actOrSlug;
  if (!rawAct) throw new Error(`Act negăsit în index: ${actOrSlug}`);

  const textAct = actIndex.textTargetOf(rawAct) ?? rawAct;
  const adopting = actIndex.adoptingActOf(rawAct) ?? actIndex.adoptingActOf(textAct);
  const latest = store.latestDoc(textAct.id);
  if (!latest) throw new Error(`Act fără text în store: ${textAct.slug}`);

  const parsed = parseDocument(latest.doc, store.units(latest.doc));
  const workUri = aknWorkUri(rawAct, adopting);
  const exprDate = latest.version?.valid_from || latest.doc?.as_of || textAct.mo_date || textAct.act_date || dataDate;
  const expressionUri = `${workUri}/ron@${exprDate}`;
  const manifestationUri = `${expressionUri}/!main.xml`;
  const enactmentDate = textAct.act_date || textAct.mo_date || `${textAct.year || '1900'}-01-01`;
  const pubDate = textAct.mo_date || enactmentDate;
  const issuerKey = cleanXmlId(textAct.issuer_key || 'parlamentul', 'parlamentul');

  const allocEid = createEidRegistry();
  const refCounter = { n: 0 };
  const sanctions = [];
  const deadlines = [];
  const ctx = {
    allocEid,
    refCounter,
    sanctions,
    deadlines,
    actIndex: includeRefs ? actIndex : null,
    sourceAct: textAct,
  };

  // Renderizăm corpul și anexele întâi ca să colectăm sancțiunile/termenele pentru `<proprietary>`
  const bodyArticlesXml = parsed.mainUnits.map((u) => renderArticle(u, '', '      ', ctx));

  const attachmentsXml = [];
  for (let i = 0; i < parsed.annexes.length; i++) {
    const ax = parsed.annexes[i];
    const attEid = allocEid(`att_${i + 1}`);
    const docEid = allocEid(aknEid(ax.id) ?? `annex_${i + 1}`);
    const axLines = [];
    axLines.push(`      <attachment eId="${xmlEscape(attEid)}">`);
    axLines.push(`        <doc name="anexa" eId="${xmlEscape(docEid)}">`);
    axLines.push(`          <meta><identification source="#straja-legi"><FRBRWork><FRBRthis value="${xmlEscape(workUri)}/!${xmlEscape(docEid)}"/><FRBRuri value="${xmlEscape(workUri)}"/><FRBRdate date="${xmlEscape(enactmentDate)}" name="enactment"/><FRBRauthor href="#${xmlEscape(issuerKey)}"/><FRBRcountry value="ro"/></FRBRWork><FRBRExpression><FRBRthis value="${xmlEscape(expressionUri)}/!${xmlEscape(docEid)}"/><FRBRuri value="${xmlEscape(expressionUri)}"/><FRBRdate date="${xmlEscape(exprDate)}" name="consolidation"/><FRBRauthor href="#legislatie-just-ro"/><FRBRlanguage language="ron"/></FRBRExpression><FRBRManifestation><FRBRthis value="${xmlEscape(expressionUri)}/!${xmlEscape(docEid)}.xml"/><FRBRuri value="${xmlEscape(expressionUri)}.akn"/><FRBRdate date="${xmlEscape(dataDate)}" name="generation"/><FRBRauthor href="#straja-legi"/></FRBRManifestation></identification></meta>`);
    axLines.push(`          <mainBody>`);
    if (ax.units.length > 0) {
      for (const u of ax.units) {
        axLines.push(renderArticle(u, ax.id, '            ', ctx));
      }
    } else if (ax.lines.length > 0) {
      axLines.push(`            <p>${xmlEscape(ax.lines.slice(0, 60).join('\n'))}</p>`);
    } else {
      axLines.push(`            <p/>`);
    }
    axLines.push(`          </mainBody>`);
    axLines.push(`        </doc>`);
    axLines.push(`      </attachment>`);
    attachmentsXml.push(axLines.join('\n'));
  }

  // Extragem evenimente de lifecycle (max 30 cele mai recente relații modificatoare din meta.sqlite)
  const relRows = store.meta
    .prepare(
      `SELECT r.effect, r.effective_on, r.published_on, s.slug AS src_slug, s.cite AS src_cite
       FROM relations r
       JOIN acts s ON s.id = r.from_id
       WHERE r.to_id = ? AND r.effect IN ('modifica', 'completeaza', 'abroga')
       ORDER BY COALESCE(r.effective_on, r.published_on, '') DESC
       LIMIT 30`,
    )
    .all(textAct.id);

  const lifecycleEvents = [
    `        <eventRef eId="${xmlEscape(allocEid('evt_enactment'))}" date="${xmlEscape(enactmentDate)}" source="#${xmlEscape(issuerKey)}" type="generation"/>`,
  ];
  for (let i = 0; i < relRows.length; i++) {
    const r = relRows[i];
    const d = r.effective_on || r.published_on;
    if (!d) continue;
    const evType = r.effect === 'abroga' ? 'repeal' : 'amendment';
    lifecycleEvents.push(
      `        <eventRef eId="${xmlEscape(allocEid(`evt_${i + 1}`))}" date="${xmlEscape(d)}" source="#straja-legi" type="${evType}"/>`,
    );
  }

  const preambleParas = parsed.preamble.lines
    .filter((l) => l && l.trim())
    .slice(0, 30)
    .map((l) => `      <p>${xmlEscape(l)}</p>`);

  const moInfo = store.meta
    .prepare('SELECT mo_part, mo_number, mo_date FROM acts WHERE id = ?')
    .get(textAct.id);

  const xmlParts = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<akomaNtoso xmlns="${AKN_NS}">`,
    `  <act name="${xmlEscape(cleanXmlId(rawAct.kind, 'act'))}">`,
    `    <meta>`,
    `      <identification source="#straja-legi">`,
    `        <FRBRWork>`,
    `          <FRBRthis value="${xmlEscape(workUri)}/!main"/>`,
    `          <FRBRuri value="${xmlEscape(workUri)}"/>`,
    `          <FRBRdate date="${xmlEscape(enactmentDate)}" name="enactment"/>`,
    `          <FRBRauthor href="#${xmlEscape(issuerKey)}"/>`,
    `          <FRBRcountry value="ro"/>`,
    ...(textAct.number_norm ? [`          <FRBRnumber value="${xmlEscape(textAct.number_norm)}"/>`] : []),
    `        </FRBRWork>`,
    `        <FRBRExpression>`,
    `          <FRBRthis value="${xmlEscape(expressionUri)}/!main"/>`,
    `          <FRBRuri value="${xmlEscape(expressionUri)}"/>`,
    `          <FRBRdate date="${xmlEscape(exprDate)}" name="consolidation"/>`,
    `          <FRBRauthor href="#legislatie-just-ro"/>`,
    `          <FRBRlanguage language="ron"/>`,
    `        </FRBRExpression>`,
    `        <FRBRManifestation>`,
    `          <FRBRthis value="${xmlEscape(manifestationUri)}"/>`,
    `          <FRBRuri value="${xmlEscape(expressionUri)}.akn"/>`,
    `          <FRBRdate date="${xmlEscape(dataDate)}" name="generation"/>`,
    `          <FRBRauthor href="#straja-legi"/>`,
    `        </FRBRManifestation>`,
    `      </identification>`,
    `      <publication date="${xmlEscape(pubDate)}" name="Monitorul Oficial al României${moInfo?.mo_part ? `, Partea ${moInfo.mo_part}` : ''}"${moInfo?.mo_number ? ` number="${xmlEscape(String(moInfo.mo_number))}"` : ''} showAs="${xmlEscape(rawAct.cite)}"/>`,
    `      <lifecycle source="#straja-legi">`,
    ...lifecycleEvents,
    `      </lifecycle>`,
    `      <references source="#straja-legi">`,
    `        <TLCOrganization eId="${xmlEscape(allocEid('straja-legi'))}" href="/akn/ro/ontology/organization/straja-legi" showAs="Straja Legi (destraja.ro)"/>`,
    `        <TLCOrganization eId="${xmlEscape(allocEid('legislatie-just-ro'))}" href="/akn/ro/ontology/organization/legislatie-just-ro" showAs="Portalul Legislativ (legislatie.just.ro)"/>`,
    `        <TLCOrganization eId="${xmlEscape(allocEid(issuerKey))}" href="/akn/ro/ontology/organization/${xmlEscape(issuerKey)}" showAs="${xmlEscape(textAct.issuer_key || 'Parlamentul României')}"/>`,
    `      </references>`,
    `      <proprietary source="#straja-legi" xmlns:sl="${STRAJA_NS}">`,
    `        <sl:corpusMeta slug="${xmlEscape(rawAct.slug)}" status="${xmlEscape(rawAct.status || 'necunoscut')}" docSource="${xmlEscape(latest.source)}" integrated="${xmlEscape(latest.version?.integrated || 'none')}" validFrom="${xmlEscape(exprDate)}" articles="${parsed.mainUnits.length}" annexes="${parsed.annexes.length}" inlineRefs="${refCounter.n}"/>`,
    ...sanctions.slice(0, 200).map(
      (s) =>
        `        <sl:sanction unitEid="${xmlEscape(s.unitEid)}" minLei="${s.minLei}" maxLei="${s.maxLei}" currency="${s.currency}"${s.obligationRef ? ` obligationRef="${xmlEscape(aknEid(s.obligationRef) ?? s.obligationRef)}"` : ''}/>`,
    ),
    ...deadlines.slice(0, 200).map(
      (d) => `        <sl:deadline unitEid="${xmlEscape(d.unitEid)}" amount="${d.amount}" unit="${xmlEscape(d.unit)}"/>`,
    ),
    `      </proprietary>`,
    `    </meta>`,
    `    <preface eId="${xmlEscape(allocEid('preface'))}">`,
    `      <longTitle><p><docTitle>${xmlEscape(rawAct.code_name ? `${rawAct.code_name} — ${rawAct.cite}` : `${rawAct.cite}${rawAct.title ? ` ${rawAct.title}` : ''}`)}</docTitle></p></longTitle>`,
    `    </preface>`,
    ...(preambleParas.length
      ? [`    <preamble eId="${xmlEscape(allocEid('preamble'))}">`, ...preambleParas, `    </preamble>`]
      : []),
    `    <body eId="${xmlEscape(allocEid('body'))}">`,
    ...(bodyArticlesXml.length ? bodyArticlesXml : [`      <article eId="${xmlEscape(allocEid('art_empty'))}"><num>Text</num><content><p/></content></article>`]),
    `    </body>`,
    ...(attachmentsXml.length ? [`    <attachments>`, ...attachmentsXml, `    </attachments>`] : []),
    `  </act>`,
    `</akomaNtoso>`,
  ];

  const xml = xmlParts.join('\n') + '\n';
  return {
    xml,
    workUri,
    expressionUri,
    stats: {
      slug: rawAct.slug,
      articles: parsed.mainUnits.length,
      annexes: parsed.annexes.length,
      inline_refs: refCounter.n,
      sanctions_extracted: sanctions.length,
      deadlines_extracted: deadlines.length,
      bytes: Buffer.byteLength(xml, 'utf8'),
    },
  };
}

/**
 * Serializează un proiect de lege din `data/citari/<slug>.json` în OASIS Akoma Ntoso 3.0 `<bill>`
 * cu `<analysis><activeModifications><textualMod>` mapate pe URI-urile AKN țintă.
 */
export function billToAknXml(slug, { actIndex, billMeta, dataDir = DEFAULT_DATA_DIR, dataDate = '2026-12-08' }) {
  const citPath = path.join(dataDir, 'citari', `${slug}.json`);
  if (!fs.existsSync(citPath)) throw new Error(`Fișier citari lipsă pentru proiect: ${slug}`);
  const cit = JSON.parse(fs.readFileSync(citPath, 'utf8'));
  const bm = billMeta?.get(slug) ?? {
    slug,
    billId: cit.billId ?? slug,
    title: cit.billId ?? slug,
    chamber: slug.startsWith('b') ? 'senat' : 'camera',
    stage: 'necunoscut',
    registered: null,
  };
  const own = cit.own ?? {};
  const pickedForm = ['camera', 'senat', 'initiator'].find((k) => own[k] && Object.keys(own[k]).length) ?? Object.keys(own)[0];
  if (!pickedForm) throw new Error(`Proiect fără forme text în citari: ${slug}`);

  const resolvedActs = (cit.acts ?? []).map((a) => {
    const bySlug = a.acte ? actIndex.bySlug.get(a.acte) : null;
    if (bySlug) return bySlug;
    if (a.portalId && actIndex.getAct(a.portalId)) return actIndex.getAct(a.portalId);
    return null;
  });

  const chamberSlug = bm.chamber === 'senat' ? 'senat' : 'cdep';
  const yearMatch = /(\d{4})$/.exec(slug);
  const billYear = yearMatch ? yearMatch[1] : dataDate.slice(0, 4);
  const workUri = `/akn/ro/bill/${chamberSlug}/${billYear}/${cleanXmlId(slug)}`;
  const exprDate = bm.registered || dataDate;
  const expressionUri = `${workUri}/ron@${exprDate}`;
  const allocEid = createEidRegistry();
  const refCounter = { n: 0 };

  const activeMods = [];
  const articlesXml = [];
  const entries = Object.entries(own[pickedForm]);

  const OP_TO_MOD = {
    modifica: 'substitution',
    introduce: 'insertion',
    abroga: 'repeal',
    completeaza: 'insertion',
    proroga: 'substitution',
  };

  let modSeq = 0;
  for (const [ptId, ptObj] of entries) {
    const artEid = allocEid(aknEid(ptId) ?? ptId);
    const rawText = String(ptObj.text ?? '');
    const { headerTargetText, op } = parseAmendingHeader(rawText);
    const targetAct = ptObj.act != null ? resolvedActs[ptObj.act] : null;
    const textAct = targetAct ? (actIndex.textTargetOf(targetAct) ?? targetAct) : null;
    const adopting = targetAct ? actIndex.adoptingActOf(targetAct) : null;

    if (textAct && OP_TO_MOD[op]) {
      const targetRefIds = [];
      for (const r of ptObj.refs ?? []) {
        if (r.act === ptObj.act && Array.isArray(r.ids)) targetRefIds.push(...r.ids);
      }
      let unitIds = [];
      if (op === 'introduce') {
        unitIds = extractInsertedUnitIds(headerTargetText, [...new Set(targetRefIds)]);
      } else {
        const mRenCut = RENUMBER_CLAUSE_RE.exec(headerTargetText);
        const clause = mRenCut ? headerTargetText.slice(0, mRenCut.index) : headerTargetText;
        unitIds = [...new Set(findRefs(clause).flatMap((r) => refIds(r)))];
      }
      if (!unitIds.length) unitIds = [null];
      for (const uid of unitIds) {
        const destUri = aknRef(textAct, uid, adopting).uri;
        const modEid = allocEid(`mod_${++modSeq}`);
        activeMods.push(
          `          <textualMod eId="${xmlEscape(modEid)}" type="${OP_TO_MOD[op]}">\n` +
            `            <source href="#${xmlEscape(artEid)}"/>\n` +
            `            <destination href="${xmlEscape(destUri)}"/>\n` +
            `          </textualMod>`,
        );
      }
    }

    const paras = rawText
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => `          <p>${renderInlineTextWithRefs(l, actIndex, textAct ?? { id: -1, slug, kind: 'lege' }, allocEid, refCounter)}</p>`);

    articlesXml.push(
      `      <article eId="${xmlEscape(artEid)}">\n` +
        `        <num>${xmlEscape(ptObj.label ?? ptId)}</num>\n` +
        `        <content>\n` +
        (paras.length ? paras.join('\n') : `          <p/>`) +
        `\n        </content>\n` +
        `      </article>`,
    );
  }

  const xmlParts = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<akomaNtoso xmlns="${AKN_NS}">`,
    `  <bill name="proiect-lege">`,
    `    <meta>`,
    `      <identification source="#straja-legi">`,
    `        <FRBRWork>`,
    `          <FRBRthis value="${xmlEscape(workUri)}/!main"/>`,
    `          <FRBRuri value="${xmlEscape(workUri)}"/>`,
    `          <FRBRdate date="${xmlEscape(exprDate)}" name="registration"/>`,
    `          <FRBRauthor href="#${chamberSlug}"/>`,
    `          <FRBRcountry value="ro"/>`,
    `          <FRBRnumber value="${xmlEscape(bm.billId)}"/>`,
    `        </FRBRWork>`,
    `        <FRBRExpression>`,
    `          <FRBRthis value="${xmlEscape(expressionUri)}/!main"/>`,
    `          <FRBRuri value="${xmlEscape(expressionUri)}"/>`,
    `          <FRBRdate date="${xmlEscape(exprDate)}" name="${xmlEscape(pickedForm)}"/>`,
    `          <FRBRauthor href="#${chamberSlug}"/>`,
    `          <FRBRlanguage language="ron"/>`,
    `        </FRBRExpression>`,
    `        <FRBRManifestation>`,
    `          <FRBRthis value="${xmlEscape(expressionUri)}/!main.xml"/>`,
    `          <FRBRuri value="${xmlEscape(expressionUri)}.akn"/>`,
    `          <FRBRdate date="${xmlEscape(dataDate)}" name="generation"/>`,
    `          <FRBRauthor href="#straja-legi"/>`,
    `        </FRBRManifestation>`,
    `      </identification>`,
    ...(activeMods.length
      ? [
          `      <analysis source="#straja-legi">`,
          `        <activeModifications>`,
          ...activeMods,
          `        </activeModifications>`,
          `      </analysis>`,
        ]
      : []),
    `      <references source="#straja-legi">`,
    `        <TLCOrganization eId="${xmlEscape(allocEid('straja-legi'))}" href="/akn/ro/ontology/organization/straja-legi" showAs="Straja Legi (destraja.ro)"/>`,
    `        <TLCOrganization eId="${xmlEscape(allocEid(chamberSlug))}" href="/akn/ro/ontology/organization/${chamberSlug}" showAs="${chamberSlug === 'senat' ? 'Senatul României' : 'Camera Deputaților'}"/>`,
    `      </references>`,
    `      <proprietary source="#straja-legi" xmlns:sl="${STRAJA_NS}">`,
    `        <sl:billMeta slug="${xmlEscape(slug)}" billId="${xmlEscape(bm.billId)}" chamber="${xmlEscape(bm.chamber)}" stage="${xmlEscape(bm.stage)}" form="${xmlEscape(pickedForm)}" modifications="${activeMods.length}"/>`,
    `      </proprietary>`,
    `    </meta>`,
    `    <preface eId="${xmlEscape(allocEid('preface'))}">`,
    `      <longTitle><p><docTitle>${xmlEscape(bm.title)}</docTitle></p></longTitle>`,
    `    </preface>`,
    `    <body eId="${xmlEscape(allocEid('body'))}">`,
    ...articlesXml,
    `    </body>`,
    `  </bill>`,
    `</akomaNtoso>`,
  ];

  const xml = xmlParts.join('\n') + '\n';
  return {
    xml,
    workUri,
    expressionUri,
    stats: {
      slug,
      bill_id: bm.billId,
      articles: entries.length,
      active_modifications: activeMods.length,
      inline_refs: refCounter.n,
      bytes: Buffer.byteLength(xml, 'utf8'),
    },
  };
}

/**
 * Validator strict XML + invarianți OASIS Akoma Ntoso 3.0 (fără dependențe externe).
 * Verifică: declarație XML, namespace AKN 3.0, balansarea exactă a tuturor etichetelor,
 * lipsa entităților/caracterelor invalide, unicitatea globală a `eId`-urilor, ierarhia FRBR și existența `<body>`.
 */
export function validateAknXml(xml) {
  const errors = [];
  if (typeof xml !== 'string' || !xml.trim()) {
    return { valid: false, errors: ['Empty XML document'], eidCount: 0, refCount: 0, articleCount: 0 };
  }
  if (!xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')) {
    errors.push('Missing standard UTF-8 XML declaration');
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(xml)) {
    errors.push('Illegal XML 1.0 control characters present');
  }

  // Eliminăm declarația XML și comentariile
  const stripped = xml.replace(/^<\?xml[^>]*\?>\s*/, '').replace(/<!--[\s\S]*?-->/g, '');
  const stack = [];
  const eids = new Set();
  const duplicateEids = [];
  let refCount = 0;
  let articleCount = 0;
  let sawAknRoot = false;
  let sawFrbrWork = false;
  let sawFrbrExpr = false;
  let sawFrbrManif = false;
  let sawBody = false;

  const TOKEN_RE = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*="[^"]*")*)\s*(\/?)>|([^<]+)/g;
  let lastIndex = 0;

  for (const m of stripped.matchAll(TOKEN_RE)) {
    if (m.index !== lastIndex) {
      errors.push(`Unparseable XML syntax near offset ${lastIndex}: ${JSON.stringify(stripped.slice(lastIndex, lastIndex + 40))}`);
      break;
    }
    lastIndex = m.index + m[0].length;

    if (m[5] !== undefined) {
      // Text node: nu trebuie să conțină `>` liber sau `&` ne-escapat
      const txt = m[5];
      if (/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/.test(txt)) {
        errors.push(`Unescaped ampersand in text near offset ${m.index}`);
      }
      continue;
    }

    const isClose = m[1] === '/';
    const tag = m[2];
    const attrs = m[3] || '';
    const isSelfClose = m[4] === '/';

    if (isClose) {
      if (!stack.length || stack[stack.length - 1] !== tag) {
        errors.push(`Mismatched closing tag </${tag}> (expected </${stack[stack.length - 1] ?? 'EOF'}>)`);
        break;
      }
      stack.pop();
      continue;
    }

    if (tag === 'akomaNtoso' && stack.length === 0) {
      sawAknRoot = attrs.includes(`xmlns="${AKN_NS}"`);
      if (!sawAknRoot) errors.push(`Root <akomaNtoso> missing namespace ${AKN_NS}`);
    }
    if (tag === 'FRBRWork') sawFrbrWork = true;
    if (tag === 'FRBRExpression') sawFrbrExpr = true;
    if (tag === 'FRBRManifestation') sawFrbrManif = true;
    if (tag === 'body') sawBody = true;
    if (tag === 'article') articleCount++;
    if (tag === 'ref') refCount++;

    // Verificăm atributele (`eId` unic și format NCName, entități valide)
    for (const am of attrs.matchAll(/\s+([A-Za-z_][\w:.-]*)="([^"]*)"/g)) {
      const [, attrName, attrVal] = am;
      if (/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/.test(attrVal)) {
        errors.push(`Unescaped ampersand in attribute ${attrName} on <${tag}>`);
      }
      if (attrName === 'eId') {
        if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(attrVal)) {
          errors.push(`Invalid XML NCName eId="${attrVal}" on <${tag}>`);
        }
        if (eids.has(attrVal)) duplicateEids.push(attrVal);
        else eids.add(attrVal);
      }
    }

    if (!isSelfClose) stack.push(tag);
  }

  if (lastIndex !== stripped.length) {
    errors.push(`Trailing unparsed XML content at offset ${lastIndex}`);
  }
  if (stack.length > 0) {
    errors.push(`Unclosed XML tags: ${stack.join(', ')}`);
  }
  if (duplicateEids.length > 0) {
    errors.push(`Duplicate eId values (${duplicateEids.length}): ${duplicateEids.slice(0, 5).join(', ')}`);
  }
  if (!sawAknRoot) errors.push('Missing <akomaNtoso> root');
  if (!sawFrbrWork || !sawFrbrExpr || !sawFrbrManif) errors.push('Incomplete FRBRWork/FRBRExpression/FRBRManifestation metadata');
  if (!sawBody) errors.push('Missing <body> element');

  return {
    valid: errors.length === 0,
    errors,
    eidCount: eids.size,
    refCount,
    articleCount,
  };
}

/** Exportă un lot de acte și proiecte verificate în `out/akn/`, validează 100% XML-ul și salvează `manifest.json`. */
export function runAknExport({
  acteDir = DEFAULT_ACTE_DIR,
  dataDir = DEFAULT_DATA_DIR,
  outDir = DEFAULT_OUT_DIR,
  actSlugs = [
    'cod-fiscal-2015',
    'cod-muncii-2003',
    'cod-de-procedura-civila-2010',
    'cod-silvic-2024',
    'cod-amenajarii-2026',
    'og-2-2001',
    'lege-265-2022',
    'oug-124-2021',
    'oug-57-2019',
    'lege-143-2000',
    'lege-544-2001',
    'lege-349-2002',
  ],
  billSlugs = [
    'plx-138-2026',
    'plx-298-2023',
    'plx-420-2024',
    'plx-121-2026',
    'plx-637-2026',
    'plx-638-2026',
    'plx-111-2026',
    'plx-82-2026',
    'b636-2026',
    'plx-352-2023',
    'b544-2026',
    'plx-353-2026',
  ],
} = {}) {
  const t0 = Date.now();
  const store = openStore(acteDir);
  try {
    const actIndex = buildActIndex(store.meta);
    const billMeta = loadBillMetadata(dataDir);
    fs.mkdirSync(path.join(outDir, 'acts'), { recursive: true });
    fs.mkdirSync(path.join(outDir, 'bills'), { recursive: true });

    const manifest = {
      generated_at: new Date().toISOString(),
      schema: AKN_NS,
      acts: [],
      bills: [],
      totals: {
        exported_acts: 0,
        exported_bills: 0,
        validated_ok: 0,
        validated_failed: 0,
        total_articles_xml: 0,
        total_inline_refs_xml: 0,
        total_bytes: 0,
      },
    };

    for (const slug of actSlugs) {
      if (!actIndex.bySlug.has(slug)) continue;
      const res = actToAknXml(store, actIndex, slug);
      const val = validateAknXml(res.xml);
      const filePath = path.join(outDir, 'acts', `${slug}.akn.xml`);
      fs.writeFileSync(filePath, res.xml, 'utf8');
      manifest.acts.push({
        slug,
        kind: 'act',
        file: `acts/${slug}.akn.xml`,
        work_uri: res.workUri,
        expression_uri: res.expressionUri,
        valid: val.valid,
        errors: val.errors,
        articles: res.stats.articles,
        annexes: res.stats.annexes,
        inline_refs: res.stats.inline_refs,
        sanctions: res.stats.sanctions_extracted,
        deadlines: res.stats.deadlines_extracted,
        eids: val.eidCount,
        bytes: res.stats.bytes,
      });
      manifest.totals.exported_acts++;
      if (val.valid) manifest.totals.validated_ok++;
      else manifest.totals.validated_failed++;
      manifest.totals.total_articles_xml += res.stats.articles;
      manifest.totals.total_inline_refs_xml += res.stats.inline_refs;
      manifest.totals.total_bytes += res.stats.bytes;
    }

    for (const slug of billSlugs) {
      if (!fs.existsSync(path.join(dataDir, 'citari', `${slug}.json`))) continue;
      const res = billToAknXml(slug, { actIndex, billMeta, dataDir });
      const val = validateAknXml(res.xml);
      const filePath = path.join(outDir, 'bills', `${slug}.akn.xml`);
      fs.writeFileSync(filePath, res.xml, 'utf8');
      manifest.bills.push({
        slug,
        kind: 'bill',
        bill_id: res.stats.bill_id,
        file: `bills/${slug}.akn.xml`,
        work_uri: res.workUri,
        valid: val.valid,
        errors: val.errors,
        articles: res.stats.articles,
        active_modifications: res.stats.active_modifications,
        inline_refs: res.stats.inline_refs,
        eids: val.eidCount,
        bytes: res.stats.bytes,
      });
      manifest.totals.exported_bills++;
      if (val.valid) manifest.totals.validated_ok++;
      else manifest.totals.validated_failed++;
      manifest.totals.total_articles_xml += res.stats.articles;
      manifest.totals.total_inline_refs_xml += res.stats.inline_refs;
      manifest.totals.total_bytes += res.stats.bytes;
    }

    manifest.runtime_ms = Date.now() - t0;
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    return manifest;
  } finally {
    store.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const m = runAknExport();
  console.log(
    `[akn-xml] Exportat și validat ${m.totals.exported_acts} acte + ${m.totals.exported_bills} proiecte în ${(m.runtime_ms / 1000).toFixed(2)}s ` +
      `(${m.totals.validated_ok} OK, ${m.totals.validated_failed} erori, ${m.totals.total_articles_xml} articole, ${m.totals.total_inline_refs_xml} <ref> inline, ${(m.totals.total_bytes / 1024 / 1024).toFixed(2)} MB XML).`,
  );
  for (const a of m.acts) {
    console.log(`  ACT  ${a.slug.padEnd(28)} valid=${a.valid} arts=${String(a.articles).padStart(4)} refs=${String(a.inline_refs).padStart(5)} sanctions=${a.sanctions} deadlines=${a.deadlines} (${(a.bytes / 1024).toFixed(0)} KB)`);
  }
  for (const b of m.bills) {
    console.log(`  BILL ${b.slug.padEnd(28)} valid=${b.valid} arts=${String(b.articles).padStart(4)} mods=${String(b.active_modifications).padStart(3)} refs=${String(b.inline_refs).padStart(4)} (${(b.bytes / 1024).toFixed(0)} KB)`);
  }
}
