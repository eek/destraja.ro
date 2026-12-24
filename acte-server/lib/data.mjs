// O generație de date (contract §3–§6): meta.sqlite și fragmentele de texte, deschise doar pentru citire, cu
// immutable=1 (fișierele nu se mai schimbă după activare). Fiecare cerere ține generația cu care a început; o generație
// retrasă se închide după ultima cerere.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { maskCnp, parseMasked } from './cnp.mjs';
import { norm } from './norm.mjs';
import { todayRo } from './format.mjs';
import { courtLabels, tidyUnit } from './textul.mjs';

export const SCHEMA_SUPPORTED = { min: 1, max: 1 };
const MAX_DOC = 48 * 1024 * 1024;

// Relațiile care schimbă un act (contorul paginii); abrogarea totală e starea lui, nu o modificare.
const CHANGES = new Set(['modifica', 'completeaza', 'suspenda', 'proroga', 'deroga', 'aproba_cu_modificari']);
export const isChange = (r) => CHANGES.has(r.effect) || (r.effect === 'abroga' && r.scope === 'partial');
// Părțile unui act care nu sunt textul lui propriu-zis: o formă doar cu ele e o copie incompletă.
// „Abrogat.”, „(2) Abrogat”, „... c) Abrogată. ...”: tot ce a rămas dintr-un articol abrogat.
const REPEALED_ROW = /^(?:\(?\d+(?:\^\d+)?[).]\s*|[a-zăâîșț]\)\s*|\.{3}\s*)*abrogat[ăe]?\.?(?:\s*\.{3})?$/iu;
// La actele vechi, nota de sub „Abrogat.” e scrisă ca text: „Art. 80 a fost abrogat de art. 53 din ...”.
const CHANGE_ROW = /^(?:\*+\)\s*)?(?:Art|Alin|Lit|Pct|Punct|Tez|Par)[^\s]*\s.{0,160}?\b(?:a|au) fost (?:abrogat|modificat|completat|introdus|reintrodus|eliminat|renumerotat)/iu;
const isRepealed = (unit) => {
  const blocks = (unit.blocks ?? []).filter((b) => b.t !== 'note');
  if (unit.children?.length || blocks.some((b) => (b.t ?? 'p') !== 'p')) return false;
  const rows = blocks.flatMap((b) => String(b.text ?? '').split('\n')).map((l) => l.trim()).filter(Boolean);
  return rows.some((l) => REPEALED_ROW.test(l)) && rows.every((l) => REPEALED_ROW.test(l) || CHANGE_ROW.test(l));
};
// „Abrogat.” cu altceva lipit dedesubt (semnătura, „Anexa nr. 1 Abrogată.”, titlul secțiunii care urmează): nu e un articol rămas.
const firstRow = (unit) => (unit.blocks ?? []).filter((b) => b.t !== 'note').flatMap((b) => String(b.text ?? '').split('\n')).map((l) => l.trim()).find((l) => l && !/^\*+\)?$/.test(l)) ?? '';
const startsRepealed = (unit) => /^(?:\*+\)\s*)?abrogat[ăe]?(?!\p{L})/iu.test(firstRow(unit));
// Abrogat cel puțin la început: și „(1) Abrogat.”, și formele vechi, unde sub titlu stă numai nota („a fost abrogat de pct. 1 …”).
// „Sunt abrogate următoarele …” e un articol care abrogă altceva.
const REPEAL_FIRST = /^(?:\*+\)\s*)?(?:\(1\)\s*)?(?:(?:art\S*\s+\S+\s+)?(?:a|au) fost abrogat|abrogat)[ăe]?(?!\p{L})/iu;
const FRAME = /^(?:preambul|formula|nota-)/;
// Felurile de acte care nu sunt anexa altuia, nici când le lipsește numărul.
const STANDALONE = /^(?:lege|oug|og|hg|cod|decret|decret-lege|ordin|decizie|hotarare|rectificare|comunicat)(?:-|$)/;
const HEADER_ONLY = 6000; // caractere
const isArticleItem = (it) => it.k === 'u' && /^art-/.test(it.u?.id ?? it.id ?? '');

const SMALL_WORDS = new Set(['a', 'al', 'ale', 'ai', 'și', 'de', 'din', 'în', 'la', 'cu', 'pe', 'lângă', 'pentru', 'privind']);
/** „MINISTERUL FINANȚELOR PUBLICE” → „Ministerul Finanțelor Publice”; un nume scris deja cu litere mici rămâne. */
function capsToTitle(name) {
  if (!name || name !== name.toUpperCase()) return name;
  return name.toLowerCase().replace(/[\p{L}]+/gu, (w, i) => (i && SMALL_WORDS.has(w) ? w : w[0].toUpperCase() + w.slice(1)));
}
/** Numele cel mai des folosit, în scrierea lui cu cele mai multe diacritice: portalul scrie și „Cercetarii, Inovarii si”. */
function bestName(rows) {
  const by = new Map();
  for (const { name, n } of rows) {
    if (!name) continue;
    const x = by.get(norm(name)) ?? by.set(norm(name), { n: 0, names: [] }).get(norm(name));
    x.n += n;
    x.names.push(name.replace(/[şţŞŢ]/g, (c) => ({ ş: 'ș', ţ: 'ț', Ş: 'Ș', Ţ: 'Ț' })[c]));
  }
  const best = [...by.values()].sort((a, b) => b.n - a.n)[0];
  if (!best) return null;
  const marks = (t) => (t.match(/[ăâîșț]/gi) || []).length;
  return capsToTitle(best.names.sort((a, b) => marks(b) - marks(a) || Number(a === a.toUpperCase()) - Number(b === b.toUpperCase()))[0]);
}

export function openReadOnly(file) {
  const url = `${pathToFileURL(file).href}?immutable=1`;
  return new DatabaseSync(url, { readOnly: true });
}

const ACT_COLS = `id, slug, kind, kind_label, issuer_key, issuers, number_raw, number_norm, year, act_date, cite, designation, title,
  mo_part, mo_number, mo_bis, mo_date, in_force_from, in_force_source, status, status_source, status_by, status_from, has_text,
  text_policy, minor, indexable, is_code, code_of, code_name, portal_id, latest_form_id, latest_form_from, flags, updated_at`;

export class Generation {
  /** dir: directorul generației (gen-<n>), blobsDir: directorul fragmentelor (data/blobs). */
  constructor(dir, blobsDir) {
    this.dir = dir;
    this.blobsDir = blobsDir;
    this.refs = 0;
    this.retired = false;
    this.closed = false;
  }

  open() {
    const manifest = JSON.parse(fs.readFileSync(path.join(this.dir, 'manifest.json'), 'utf8'));
    if (manifest.kind !== 'acte-data') throw new Error('manifest: kind');
    this.manifest = manifest;
    this.db = openReadOnly(path.join(this.dir, 'meta.sqlite'));
    const meta = Object.fromEntries(this.db.prepare('SELECT key, value FROM meta').all().map((r) => [r.key, r.value]));
    this.meta = meta;
    this.schema = Number(meta.schema);
    this.generation = Number(meta.generation);
    this.dataDate = meta.data_date || null;
    if (!(this.schema >= SCHEMA_SUPPORTED.min && this.schema <= SCHEMA_SUPPORTED.max)) throw new Error(`schema ${meta.schema} nesuportată`);
    if (this.generation !== manifest.generation) throw new Error('meta.generation ≠ manifest.generation');
    this.shards = new Map();
    for (const s of manifest.shards || []) {
      const file = path.join(this.blobsDir, `${String(s.seq).padStart(6, '0')}.sqlite`);
      const db = openReadOnly(file);
      this.shards.set(s.seq, { db, get: db.prepare('SELECT n, z FROM blob WHERE hash = ?') });
    }
    this.prepare();
    this.hasConfidence = this.db.prepare('PRAGMA table_info(relations)').all().some((c) => c.name === 'confidence');
    this.contested = { relations: new Set(), acts: new Set() };
    return this;
  }

  /** Lista „contestată” din versiune (contract §3.5), aplicată peste generație. */
  setContested(c) {
    this.contested = { relations: new Set(c?.relations || []), acts: new Set(c?.acts || []) };
  }

  /** Încrederea efectivă a unei relații: contestată din listă, altfel coloana; fără coloană = neconfirmată. */
  confidence(r) {
    if (this.contested.relations.has(r.id)) return 'contested';
    if (!this.hasConfidence) return null;
    return r.confidence || null;
  }
  isConfirmed(r) {
    return this.confidence(r) === 'confirmed';
  }

  /** Starea pe care pagina o poate afirma (contract §3.4), ca valoare, sau null: vezi statusView(). */
  statusShown(act, today) {
    return this.statusView(act, today)?.value ?? null;
  }

  /**
   * Ce poate afirma pagina despre starea actului, sau null (fără etichetă). Contract §3.3–§3.4, v1.6:
   *  - abrogat / suspendat: doar cu relația care o produce, confirmată (și totală, la abrogare);
   *  - respins (v1.10, status_source 'law'): ordonanța respinsă de legea din status_by;
   *  - in_vigoare, din rând: exportul o dă doar cu o dovadă recentă (o modificare confirmată, o formă consolidată);
   *  - lege de aprobare (status_source 'ordinance', status 'urmeaza_ordonanta'): { value: 'urmeaza_ordonanta', follows:
   *    ordonanța, inner: starea ordonanței după regulile ei, sau null }. status_by trebuie să fie o OUG/OG. Primim și
   *    forma în care legea poartă direct starea ordonanței (status abrogat, status_source 'ordinance'): tot ordonanța decide;
   *  - incorporat (status_source 'amended_act'), din rând, cu actul modificat (`into`) când status_by e dat și există;
   *  - ratificat (status_source 'title'), din rând;
   *  - expirat, din rând, doar cu status_from la 31 decembrie (bugetul unui an trecut).
   * necunoscut rămâne null: pagina spune atunci că nu poate confirma (render.mjs, statusSentence).
   */
  statusView(act, today = todayRo()) {
    if (!act || this.contested.acts.has(act.slug)) return null;
    if (act.status_source === 'ordinance' || act.status_source === 'decree' || act.status === 'urmeaza_ordonanta') {
      const ord = this.byId(act.status_by);
      // v1.6.1: o lege de aprobare a unui decret (status_source 'decree') urmează decretul, la fel ca pe o ordonanță.
      const kinds = act.status_source === 'decree' ? ['decret', 'decret-lege'] : ['oug', 'og'];
      if (!ord || !kinds.includes(ord.kind) || ord.status_source === 'ordinance' || ord.status_source === 'decree' || ord.status === 'urmeaza_ordonanta') return null;
      return { value: 'urmeaza_ordonanta', follows: ord, inner: this.statusView(ord, today)?.value ?? null };
    }
    if (act.status === 'incorporat') {
      if (act.status_source !== 'amended_act') return null;
      const into = act.status_by != null ? this.byId(act.status_by) : null;
      return act.status_by != null && !into ? null : { value: 'incorporat', into };
    }
    if (act.status === 'ratificat') return act.status_source === 'title' ? { value: 'ratificat' } : null;
    if (act.status === 'expirat') return /^\d{4}-12-31$/.test(act.status_from || '') ? { value: 'expirat' } : null;
    if (act.status === 'in_vigoare') {
      // v1.14: ziua unei abrogări publicate din timp poate veni înaintea datelor noi; de atunci nu mai spunem „în vigoare”.
      const ahead = this.repealWithoutStatus(act)?.ahead;
      return ahead && ahead <= today ? null : { value: 'in_vigoare' };
    }
    if (act.status === 'respins') {
      const contested = this.q.relByPair.all(act.status_by, act.id, 'respinge').some((r) => this.contested.relations.has(r.id));
      return act.status_source === 'law' && this.byId(act.status_by)?.kind === 'lege' && !contested ? { value: 'respins' } : null;
    }
    const effect = { abrogat: 'abroga', suspendat: 'suspenda' }[act.status];
    if (!effect || act.status_by == null) return null;
    const rels = this.q.relByPair.all(act.status_by, act.id, effect);
    return rels.some((r) => this.isConfirmed(r) && (effect !== 'abroga' || r.scope === 'total')) ? { value: act.status } : null;
  }

  /** Contorul modificărilor, doar din relațiile confirmate (contract §3.4, design v2 §6.4); codul și legea lui, împreună. */
  confirmedStats(id) {
    const changers = new Map();
    let unconfirmed = 0;
    for (const r of this.incoming(id)) {
      if (!this.isConfirmed(r)) {
        unconfirmed++;
        continue;
      }
      if (isChange(r) && (!changers.has(r.from_id) || (r.published_on || '') > (changers.get(r.from_id) || ''))) changers.set(r.from_id, r.published_on);
    }
    const kinds = { oug: 0, lege: 0, og: 0 };
    let last = null;
    for (const [from, date] of changers) {
      const k = this.q.actKind.get(from)?.kind;
      if (k in kinds) kinds[k]++;
      if (!last || (date || '') > (last.date || '')) last = { id: from, date };
    }
    const published = this.family(id).map((x) => this.q.actById.get(x)?.mo_date).filter(Boolean).sort()[0];
    const years = last?.date && published ? Math.max(1, (Date.parse(last.date) - Date.parse(published)) / 3.156e10) : null;
    return {
      changes: changers.size, changes_oug: kinds.oug, changes_lege: kinds.lege, changes_og: kinds.og, changes_other: changers.size - kinds.oug - kinds.lege - kinds.og,
      last_change: last?.date ?? null, last_change_by: last?.id ?? null, years: years ? Math.round(years * 10) / 10 : null, unconfirmed, verified: this.hasConfidence,
    };
  }

  /**
   * Modificările confirmate publicate după `date` (toate, fără dată), câte una pe actul care modifică, cele mai noi întâi:
   * pot lipsi din textul de la acea dată. Derogările nu: ele spun altă regulă în alt loc, cuvintele actului rămân aceleași.
   */
  changesAfter(id, date) {
    const seen = new Map();
    for (const r of this.incoming(id)) {
      if (!isChange(r) || r.effect === 'deroga' || !this.isConfirmed(r) || (date && !(r.published_on > date))) continue;
      const old = seen.get(r.from_id);
      if (!old || (r.published_on || '') > (old.published_on || '')) seen.set(r.from_id, r);
    }
    return [...seen.values()].sort((a, b) => (b.published_on || '').localeCompare(a.published_on || ''));
  }

  /**
   * Textul pe care pagina actului și „ultima” din API îl arată întâi: cel mai nou dintre forma consolidată care se aplică în
   * ziua `today` și ultima republicare din Monitorul Oficial; altfel textul publicat. O formă din care copia noastră are
   * doar preambulul sau din care lipsește grosul actului (regulamentul, anexa) nu ține loc de text: rămâne în `partial`, iar
   * textul e al celei mai noi forme întregi de după republicare (OG nr. 92/2003: cea din 2014, nu republicarea din 2007).
   * Cu `articles`, forma e bună și fără anexe: articolele ei sunt cele de azi (ale uneia mai vechi, nu). null: niciun text.
   * → { kind: 'consolidated' | 'republished' | 'published', doc, since, form, text, publication, partial }
   */
  currentText(act, today, { articles = false } = {}) {
    // Aceeași pagină îl cere de mai multe ori, iar formele ciuntite se citesc una câte una.
    const key = `${act.id}|${today}|${articles}`;
    this._current ??= new Map();
    if (!this._current.has(key)) {
      if (this._current.size >= 500) this._current.clear();
      this._current.set(key, this.chooseText(act, today, articles));
    }
    return this._current.get(key);
  }

  chooseText(act, today, articles) {
    const text = this.texts(act.id).at(-1) || null;
    const publication = text ? this.publicationOf(act, text) : null;
    const newest = this.versionAt(act.id, today);
    const republished = text?.era > 0 ? publication?.mo_date ?? '' : '';
    const newer = !!newest && republished > newest.valid_from;
    let form = newest && !newer && (!text || this.isWhole(newest, text, articles)) ? newest : null;
    if (newest && !newer && !form && !articles)
      form = this.versions(act.id).find((v) => v.doc && v.form_id !== newest.form_id && v.valid_from <= newest.valid_from && v.valid_from > republished && this.isWhole(v, text, articles, 0.6)) || null;
    if (form) return { kind: 'consolidated', doc: form.doc, since: form.valid_from, form, text: null, publication: null, partial: form.valid_from < newest.valid_from ? newest : null };
    if (!text) return null;
    return { kind: text.era > 0 ? 'republished' : 'published', doc: text.doc, since: text.era > 0 ? publication?.mo_date ?? null : null, form: null, text, publication, partial: newer ? null : newest };
  }

  /** Forma mai nouă pe care nu o avem întreagă are totuși articolele actului, nu doar numele: se pot citi la noi. */
  hasArticles(form) {
    return !!form?.doc && this.docShallow(form.doc).items.some((it) => it.k === 'u' && !FRAME.test(it.u?.id ?? it.id));
  }

  /** O formă din copia noastră are cam tot textul actului? Fără text publicat, o comparăm cu cea mai lungă formă. */
  isWholeForm(act, form) {
    // Și cu textul de atunci, și cu ultimul: oricare poate fi el însuși ciuntit. Codul consumului republicat are la noi 16
    // caractere, iar Codul silvic din 2008, 36; numai cu unul din ele, o formă fără articole ar trece drept întreagă.
    const texts = this.texts(act.id);
    const then = texts.findLast((t) => t.era > 0 && this.publicationOf(act, t)?.mo_date <= form.valid_from) ?? texts.find((t) => !(t.era > 0));
    const like = [...new Set([then, texts.at(-1)])].filter(Boolean);
    if (!like.length) like.push(...this.versions(act.id).filter((v) => v.doc).sort((a, b) => (b.chars ?? 0) - (a.chars ?? 0)).slice(0, 1));
    return like.every((t) => this.isWhole(form, t));
  }

  /** `enough`: cât din textul publicat trebuie să aibă forma ca să nu-i mai căutăm părțile; la o formă mai veche, mai mult. */
  isWhole(form, text, articles = false, enough = 0.3) {
    const count = (hash) => this.docShallow(hash).items.filter(isArticleItem).length;
    // Din unele forme au rămas doar titlul și lista actelor care le-au modificat (act-35470: 911 cuvinte, niciunul din cele 31 de
    // articole). O formă lungă fără articole e însă, de obicei, chiar actul: articolele din textul publicat sunt ale ordinului
    // care îl aprobă sau ale altei anexe (cod-de-bune-2021: cele 22 sunt ale Programului de acțiune, tipărit după Cod).
    if (form.chars < HEADER_ONLY && form.doc && text.doc && form.chars < text.chars && !count(form.doc) && count(text.doc) >= 5) return false;
    if (form.chars == null || form.chars >= enough * text.chars) return true;
    const units = (hash) => this.doc(hash).items.filter((it) => it.k === 'u').map((it) => it.u);
    const kept = new Map(units(form.doc).map((u) => [u.id, u]));
    if (![...kept.keys()].some((id) => !FRAME.test(id))) return false;
    if (articles) return true;
    // Scurtă fiindcă articolele i-au fost abrogate, nu fiindcă ne lipsesc: Legea nr. 40/1991, cu 39 din 43 abrogate în 2010.
    const repealed = [...kept.values()].filter((u) => /^art-/.test(u.id) && REPEAL_FIRST.test(firstRow(u))).length;
    if (repealed && repealed * 2 >= Math.max(count(form.doc), count(text.doc))) return true;
    // Portalul pune uneori în forma consolidată doar articolele hotărârii, fără regulamentul pe care îl aprobă: dacă o parte
    // cât jumătate din act (sau toate anexele, împreună) aproape dispare și nu scrie că e abrogată, forma nu e actul întreg.
    const size = (u) => JSON.stringify(u?.blocks ?? []).length + (u?.children ?? []).reduce((n, c) => n + size(c), 0);
    const parts = units(text.doc).map((u) => ({ id: u.id, was: size(u), is: size(kept.get(u.id)) }));
    const total = parts.reduce((n, x) => n + x.was, 0);
    const annexes = parts.filter((x) => x.id.startsWith('anexa'));
    const sum = (key) => annexes.reduce((n, x) => n + x[key], 0);
    const lost = (was, is, ids) => was >= total / 2 && is < was / 10 && !ids.some((id) => /abrogat/i.test(JSON.stringify(kept.get(id)?.blocks ?? '')));
    if (parts.some((x) => lost(x.was, x.is, [x.id])) || lost(sum('was'), sum('is'), annexes.map((x) => x.id))) return false;
    // O anexă abrogată nu scuză alta din care a rămas doar titlul (ordinele Casei de Pensii din 2011: anexa 2 abrogată, anexa 1
    // „REGULAMENT 04/05/2011”). Numai anexele scrise în formă: la o lege mult abrogată, cele abrogate pot lipsi cu totul.
    const gone = annexes.filter((x) => x.is < x.was / 10 && kept.has(x.id));
    const bare = gone.filter((x) => !/abrogat/i.test(JSON.stringify(kept.get(x.id).blocks ?? '')));
    const add = (list) => list.reduce((n, x) => n + x.was, 0);
    return !bare.length || add(bare) < (total - add(gone) + add(bare)) / 2;
  }

  /**
   * Un act din care au rămas unul-două articole (Legea nr. 213/1998: doar art. 6) sau niciunul, după forma consolidată de
   * azi: starea lui nu e „abrogat”, dar nici „în vigoare” nu spune tot. Aceeași regulă pe pagină, în API și în MCP.
   * → { total, left: [{ id, label }], since } sau null: textul nu e la noi, actul nu mai e în vigoare sau au rămas mai multe.
   */
  articlesLeft(act, today) {
    if (act.text_policy !== 'show' || this.contested.acts.has(act.slug) || ['abrogat', 'respins', 'expirat'].includes(this.statusShown(act))) return null;
    const cur = this.currentText(act, today, { articles: true });
    if (cur?.kind !== 'consolidated') return null;
    const articles = this.docShallow(cur.doc).items.filter(isArticleItem);
    if (articles.length < 5) return null;
    // Articolele se citesc pe rând: la aproape toate actele, primele câteva spun deja că a rămas mai mult.
    const max = Math.max(2, articles.length * 0.05);
    const left = [];
    for (const it of articles) {
      const u = this.unit(it);
      if (isRepealed(u)) continue;
      // Nu știm sigur ce a mai rămas din el, deci nu numărăm deloc: Legea nr. 13/2007 nu mai are niciun articol, nici art. 90.
      if (startsRepealed(u)) return null;
      left.push({ id: u.id, label: u.label });
      if (left.length > max) return null;
    }
    // O formă din care lipsesc articole ale legii n-ar da numărul adevărat: atunci nu spunem nimic.
    const first = this.texts(act.id).at(-1);
    const own = first ? this.docShallow(first.doc).items.filter(isArticleItem).length : 0;
    return own > articles.length ? null : { total: articles.length, left, since: cur.since };
  }

  /** Monitorul în care a apărut un text publicat: al publicării lui, nu al altei republicări a actului. */
  publicationOf(act, text) {
    const pubs = this.publications(act.id);
    if (text.era > 0) return pubs.find((p) => p.era === text.era && p.kind === 'republicare') || null;
    return pubs.find((p) => p.portal_id === text.portal_id && p.mo_date) || act;
  }

  /** Actul și perechea lui (codul și legea care l-a adoptat): relațiile lor sunt împărțite între cele două rânduri. */
  family(id) {
    const pair = this.codePair(this.byId(id));
    return pair ? [pair.code.id, pair.law.id] : [id];
  }

  /**
   * Abrogarea totală confirmată care nu dă (încă) starea „abrogat” (contract §3.3, v1.14): are efect abia de la o zi de după
   * datele noastre ({ ahead: ziua }) sau a căzut odată cu actul care o prevedea ({ ahead: null }). Null când nu e niciuna.
   */
  repealWithoutStatus(act) {
    if (!act || act.status === 'abrogat' || this.contested.acts.has(act.slug)) return null;
    const all = this.q.totalRepeals.all(act.id).filter((r) => this.isConfirmed(r));
    const r = all.sort((a, b) => (b.published_on || '').localeCompare(a.published_on || ''))[0];
    return r ? { r, ahead: this.dayAhead(r) } : null;
  }

  /** Ziua de la care are efect o relație, când e după datele noastre; altfel null. */
  dayAhead(r) {
    return r.effective_on && this.dataDate && r.effective_on > this.dataDate ? r.effective_on : null;
  }

  /** Toate relațiile spre act (și spre perechea lui), fără cele dintre cele două. */
  incoming(id) {
    const ids = this.family(id);
    return ids.flatMap((x) => this.q.relInAll.all(x)).filter((r) => !ids.includes(r.from_id));
  }
  outgoing(id) {
    const ids = this.family(id);
    return ids.flatMap((x) => this.q.relOutAll.all(x)).filter((r) => !ids.includes(r.to_id));
  }

  prepare() {
    const p = (sql) => this.db.prepare(sql);
    // acts.annex_of (contract v1.7, aditivă): o generație mai veche n-o are, iar actele nu au atunci anexe legate.
    this.hasAnnexOf = p('PRAGMA table_info(acts)').all().some((c) => c.name === 'annex_of');
    const cols = this.hasAnnexOf ? `${ACT_COLS}, annex_of` : ACT_COLS;
    this.q = {
      actBySlug: p(`SELECT ${cols} FROM acts WHERE slug = ?`),
      actById: p(`SELECT ${cols} FROM acts WHERE id = ?`),
      alias: p('SELECT act_id, why FROM act_aliases WHERE alias = ?'),
      pubByPortal: p('SELECT act_id FROM publications WHERE portal_id = ?'),
      actByPortal: p('SELECT id AS act_id FROM acts WHERE portal_id = ?'),
      portalAfter: p('SELECT id FROM acts WHERE portal_id > ? AND portal_id <= ? ORDER BY portal_id'),
      numbers: p('SELECT kind, issuer_key, number_norm, number_raw, year FROM act_numbers WHERE act_id = ? ORDER BY rowid'),
      issuerNames: p('SELECT issuers, count(*) AS n FROM acts WHERE kind = ? AND year = ? AND issuer_key = ? GROUP BY issuers'),
      issuer: p('SELECT name FROM issuers WHERE issuer_key = ?'),
      publications: p('SELECT portal_id, kind, era, mo_part, mo_number, mo_bis, mo_date, text_id FROM publications WHERE act_id = ? ORDER BY era, mo_date, portal_id'),
      relIn: p(`SELECT * FROM relations WHERE to_id = ? AND (? IS NULL OR effect = ?) AND (? IS NULL OR published_on >= ?)
        AND (? IS NULL OR (COALESCE(published_on, '') || '|' || id) < ?) ORDER BY COALESCE(published_on, '') DESC, id DESC LIMIT ?`),
      relOut: p(`SELECT * FROM relations WHERE from_id = ? AND (? IS NULL OR effect = ?) AND (? IS NULL OR published_on >= ?)
        AND (? IS NULL OR (COALESCE(published_on, '') || '|' || id) < ?) ORDER BY COALESCE(published_on, '') DESC, id DESC LIMIT ?`),
      portalIds: p('SELECT portal_id FROM publications WHERE act_id = ? ORDER BY CASE kind WHEN \'original\' THEN 0 WHEN \'republicare\' THEN 1 WHEN \'duplicat\' THEN 2 ELSE 3 END, portal_id'),
      relByPair: p('SELECT * FROM relations WHERE from_id = ? AND to_id = ? AND effect = ?'),
      relInAll: p('SELECT * FROM relations WHERE to_id = ?'),
      totalRepeals: p("SELECT * FROM relations WHERE to_id = ? AND effect = 'abroga' AND scope = 'total'"),
      relOutAll: p('SELECT * FROM relations WHERE from_id = ?'),
      actKind: p('SELECT kind FROM acts WHERE id = ?'),
      relCountIn: p('SELECT effect, count(*) AS n FROM relations WHERE to_id = ? GROUP BY effect ORDER BY n DESC'),
      relCountOut: p('SELECT effect, count(*) AS n FROM relations WHERE from_id = ? GROUP BY effect ORDER BY n DESC'),
      evidence: p('SELECT source, label, observed_at FROM relation_evidence WHERE relation_id = ? ORDER BY source'),
      mentionsIn: p('SELECT from_id, label FROM mentions WHERE to_id = ? LIMIT ?'),
      versions: p('SELECT form_id, era, valid_from, seq, stated_date, integrated, doc, chars FROM versions WHERE act_id = ? ORDER BY valid_from DESC, seq DESC'),
      version: p('SELECT form_id, act_id, era, valid_from, seq, stated_date, integrated, doc, chars FROM versions WHERE form_id = ?'),
      versionAt: p(`SELECT form_id, act_id, era, valid_from, seq, stated_date, integrated, doc, chars FROM versions
        WHERE act_id = ? AND valid_from <= ? AND doc IS NOT NULL ORDER BY valid_from DESC, seq DESC LIMIT 1`),
      includes: p('SELECT ord, amending_id, amending_cite, mo, state, operations, effective, notes FROM version_includes WHERE form_id = ? ORDER BY ord'),
      texts: p('SELECT id, act_id, portal_id, era, doc, chars, units, completeness, origin, quality, fetched_at, source_url FROM texts WHERE act_id = ? ORDER BY era'),
      blobShard: p('SELECT shard, n, kind FROM blob_index WHERE hash = ?'),
      cite: p(`SELECT a.id FROM act_numbers n JOIN acts a ON a.id = n.act_id WHERE n.kind = ? AND n.number_norm = ? AND (? IS NULL OR n.year = ?)
        ORDER BY a.minor, a.year DESC LIMIT 20`),
      fts: p(`WITH hits AS (SELECT rowid AS id, bm25(acts_fts, 1.0, 2.0) AS score FROM acts_fts WHERE acts_fts MATCH ? ORDER BY score LIMIT 200)
        SELECT a.id, hits.score, COALESCE(s.incoming, 0) AS incoming FROM hits JOIN acts a ON a.id = hits.id LEFT JOIN act_stats s ON s.act_id = a.id
        WHERE (? = 1 OR a.minor = 0) AND (? IS NULL OR a.year >= ?) AND (? IS NULL OR a.year <= ?)`),
      // Codurile Parlamentului de după 1990 și cele mai vechi, încă mult citate.
      codes: p(`SELECT a.id FROM acts a LEFT JOIN act_stats s ON s.act_id = a.id WHERE a.kind = 'cod' AND a.has_text = 1
        AND ((a.issuer_key = 'parlamentul' AND a.year >= 1990) OR (a.issuer_key IN ('parlamentul', 'guvernul', 'man', 'man-2') AND s.incoming >= 50))`),
      popularCodes: p("SELECT alias, act_id FROM act_aliases WHERE why = 'popular' AND alias LIKE 'codul-%' ORDER BY alias"),
      mostAmended: p(`SELECT a.id FROM act_stats s JOIN acts a ON a.id = s.act_id WHERE a.indexable = 1 AND a.status = 'in_vigoare'
        ORDER BY s.changes DESC LIMIT ?`),
      recent: p(`SELECT id FROM acts WHERE minor = 0 AND kind IN ('lege', 'oug', 'og', 'hg', 'decizie-ccr') AND mo_date IS NOT NULL
        ORDER BY mo_date DESC, id DESC LIMIT ?`),
    };
  }

  acquire() {
    this.refs++;
    return this;
  }

  release() {
    this.refs--;
    if (this.retired && this.refs <= 0) this.close();
  }

  retire() {
    this.retired = true;
    if (this.refs <= 0) this.close();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.db?.close();
    } catch {}
    for (const s of this.shards?.values() || []) {
      try {
        s.db.close();
      } catch {}
    }
  }

  // ---- acte

  act(row) {
    if (!row) return null;
    return { annex_of: null, ...row, issuers: parseJson(row.issuers, []), flags: parseJson(row.flags, []), mo_bis: !!row.mo_bis };
  }

  bySlug(slug) {
    return this.act(this.q.actBySlug.get(slug));
  }

  byId(id) {
    return id == null ? null : this.act(this.q.actById.get(id));
  }

  /** Corpul codului adoptat de o lege (acts.code_of = legea; Codul muncii pentru Legea nr. 53/2003), sau null. Legea
   *  are de obicei doar preambulul; textul e în corpul codului (contract §2.5). Cel mai nou corp, dacă sunt mai multe. */
  codeBodyOf(lawId) {
    if (!this._codeBodies) {
      this._codeBodies = new Map();
      for (const r of this.db.prepare('SELECT id, code_of FROM acts WHERE code_of IS NOT NULL ORDER BY id').all()) this._codeBodies.set(r.code_of, r.id);
    }
    return lawId == null ? null : this.byId(this._codeBodies.get(lawId) ?? null);
  }

  /**
   * Codul și legea care l-a adoptat („Legea nr. 227/2015 privind Codul fiscal” și Codul fiscal): { law, code }, pentru
   * oricare din cele două, sau null. Legea care aprobă o ordonanță sau acceptă un cod internațional are textul ei și nu e
   * o pereche.
   */
  codePair(act) {
    const code = act?.kind === 'cod' ? act : this.codeBodyOf(act?.id);
    const law = act?.kind === 'cod' ? this.byId(act.code_of) : act;
    if (!code || law?.kind !== 'lege' || !/^(?:(?:privind|cuprinz[âî]nd)\s+)?codul\s/i.test(law.title || '')) return null;
    return this.codeBodyOf(law.id)?.id === code.id ? { law, code } : null;
  }

  /** Anexele publicate ca acte separate ale unui act (acts.annex_of = actul care le aprobă; Normele metodologice ale
   *  Codului fiscal pentru HG nr. 1/2016, contract §2.5), în ordinea id-urilor. [] când generația nu are coloana. */
  annexesOf(id) {
    if (!this.hasAnnexOf || id == null) return [];
    if (!this._annexes) {
      this._annexes = new Map();
      for (const r of this.db.prepare('SELECT id, annex_of FROM acts WHERE annex_of IS NOT NULL ORDER BY id').all()) {
        if (!this._annexes.has(r.annex_of)) this._annexes.set(r.annex_of, []);
        this._annexes.get(r.annex_of).push(r.id);
      }
    }
    return (this._annexes.get(id) || []).map((x) => this.byId(x)).filter(Boolean);
  }

  /**
   * Actele spre care duc, în textul altui act, legăturile scrise doar cu felul și data documentului („NORMA 30/08/2007”), în
   * ordinea de pe portal: așa leagă portalul anexele publicate separat, iar două anexe pot avea aceeași legătură. Restul
   * mențiunilor nu se țin minte (tabelul n-are index pe actul care menționează).
   */
  linkedActs(fromId, label) {
    if (!this._dated) {
      this._dated = new Map();
      const rows = this.db.prepare("SELECT DISTINCT from_id, to_id, label FROM mentions WHERE label GLOB '[A-Z][A-Z]* [0-9][0-9]/[0-9][0-9]/[0-9][0-9][0-9][0-9]*' OR label GLOB '[A-Z][A-Z]* din [0-9]*' ORDER BY to_id").all();
      for (const r of rows) {
        const key = `${r.from_id}|${r.label.replace(/\s+/g, ' ').replace(/\s\([\d-]+\)$/, '').trim()}`;
        this._dated.set(key, [...(this._dated.get(key) || []), r.to_id]);
      }
    }
    return (this._dated.get(`${fromId}|${label}`) || []).map((id) => this.byId(id)).filter(Boolean);
  }

  /** Documentele fără număr puse pe portal imediat după un act, până la următorul act de sine stătător: anexele lui. */
  documentsAfter(act, max = 60) {
    if (act.portal_id == null) return [];
    const out = [];
    for (const { id } of this.q.portalAfter.all(act.portal_id, act.portal_id + max)) {
      const a = this.byId(id);
      if (a.number_norm || STANDALONE.test(a.kind)) break;
      out.push(a);
    }
    return out;
  }

  /** Slug, alias sau nimic: { act, canonical: bool }. */
  resolve(slug) {
    const a = this.bySlug(slug);
    if (a) return { act: a, canonical: true };
    const al = this.q.alias.get(slug);
    if (al) return { act: this.byId(al.act_id), canonical: false };
    return null;
  }

  byPortalId(pid) {
    const r = this.q.pubByPortal.get(pid) || this.q.actByPortal.get(pid);
    return r ? this.byId(r.act_id) : null;
  }

  numbers(id) {
    return this.q.numbers.all(id);
  }

  /**
   * Toate numerele unui act semnat de mai multe instituții, fiecare cu numărul și anul ei: [{ number, year, issuer }], al
   * actului întâi; null la actele cu un singur număr.
   */
  jointNumbers(act) {
    const all = this.numbers(act.id);
    const rows = all.filter((r) => r.issuer_key || !all.some((x) => x.issuer_key && x.number_norm === r.number_norm));
    if (new Set(rows.map((r) => r.number_norm)).size < 2) return null;
    const own = rows.findIndex((r) => r.number_norm === act.number_norm && r.issuer_key === act.issuer_key);
    if (own > 0) rows.unshift(...rows.splice(own, 1));
    return rows.map((r) => ({ number: r.number_raw || r.number_norm, year: r.year ?? act.year, issuer: this.issuerName(r.issuer_key, act.kind, r.year ?? act.year) }));
  }

  /**
   * Cum se numea o instituție într-un an, după actele ei de atunci: ministerele își schimbă numele, iar `issuers` ține unul
   * singur („mdlpa” e acolo „Ministerul Dezvoltării și Prognozei”). Fără acte în anul acela sau în vecinii lui: numele de acolo.
   */
  issuerName(key, kind, year) {
    if (!key) return null;
    const at = `${key}|${kind}|${year}`;
    this._issuers ??= new Map();
    if (!this._issuers.has(at)) {
      let rows = [];
      for (const y of [year, year - 1, year + 1]) if (!rows.length) rows = this.q.issuerNames.all(kind, y, key);
      this._issuers.set(at, bestName(rows.map((r) => ({ name: parseJson(r.issuers, [])[0], n: r.n }))) ?? capsToTitle(this.q.issuer.get(key)?.name ?? null));
    }
    return this._issuers.get(at);
  }

  publications(id) {
    return this.q.publications.all(id);
  }

  relations(id, dir, { effect = null, since = null, cursor = null, limit = 50 } = {}) {
    const st = dir === 'out' ? this.q.relOut : this.q.relIn;
    return st.all(id, effect, effect, since, since, cursor, cursor, limit).map((r) => ({ ...r, units: parseJson(r.units, null) }));
  }

  portalIds(id) {
    return this.q.portalIds.all(id).map((r) => r.portal_id);
  }

  /** Liste pentru pagina de start: codes | mostAmended | recent. */
  listIds(name, limit = 12) {
    const st = this.q[name];
    return (name === 'codes' ? st.all() : st.all(limit)).map((r) => r.id);
  }

  relationCounts(id) {
    const f = (rows) => Object.fromEntries(rows.map((r) => [r.effect, r.n]));
    return { incoming: f(this.q.relCountIn.all(id)), outgoing: f(this.q.relCountOut.all(id)) };
  }

  evidence(relId) {
    return this.q.evidence.all(relId).map((r) => ({ ...r, label: r.label && maskCnp(r.label) }));
  }
  mentionsIn(id, limit = 20) {
    return this.q.mentionsIn.all(id, limit);
  }
  versions(id) {
    return this.q.versions.all(id);
  }
  version(formId) {
    return this.q.version.get(formId) || null;
  }
  /** Forma care se aplica într-o zi; dintre două cu aceeași dată, cea cu textul actului, nu cea cu doar numele lui. */
  versionAt(id, date) {
    const last = this.q.versionAt.get(id, date);
    if (!last) return null;
    const longest = this.versions(id).filter((v) => v.doc && v.valid_from === last.valid_from).sort((a, b) => (b.chars ?? 0) - (a.chars ?? 0))[0];
    return (last.chars ?? Infinity) < 0.3 * (longest.chars ?? 0) ? longest : last;
  }
  includes(formId) {
    return this.q.includes.all(formId).map((r) => ({ ...r, operations: parseJson(r.operations, {}), effective: parseJson(r.effective, []) }));
  }
  texts(id) {
    return this.q.texts.all(id).map((r) => ({ ...r, completeness: parseJson(r.completeness, null) }));
  }

  // ---- texte (contract §4–§5)

  /** Singurul loc prin care ies textele actelor: pagini, API, MCP. Aici se ascund CNP-urile (cnp.mjs). */
  blob(hash) {
    const ix = this.q.blobShard.get(hash);
    if (!ix) throw new Error(`blob lipsă din index: ${hash}`);
    const shard = this.shards.get(ix.shard);
    if (!shard) throw new Error(`fragment lipsă: ${ix.shard}`);
    const row = shard.get.get(hash);
    if (!row) throw new Error(`blob lipsă din fragment: ${hash}`);
    if (row.n > MAX_DOC) throw new Error('blob prea mare');
    const buf = zlib.inflateSync(row.z, { maxOutputLength: row.n });
    if (buf.length !== row.n) throw new Error('blob: lungime greșită');
    return parseMasked(buf.toString('utf8'));
  }

  /** Documentul fără unitățile referite (doar id, hash și dimensiunea din blob_index): pentru cuprins și pagini. */
  docShallow(hash) {
    const d = this.blob(hash);
    d.items = courtLabels(d.items || []).map((it) => (it.k === 'u' && !it.u && it.h ? { ...it, n: this.q.blobShard.get(it.h)?.n ?? 0 } : it));
    return d;
  }

  /** Unitatea unui element, curățată de urmele paginii portalului (textul.mjs), fie că e în document, fie în blob-ul ei. */
  unit(it) {
    const u = tidyUnit(it.u ?? this.blob(it.h));
    return it.as && u ? { ...u, label: it.as } : u;
  }

  /** Încarcă unitățile dintr-o listă de elemente. */
  resolveItems(items) {
    return items.map((it) => (it.k === 'u' && (it.u || it.h) ? { ...it, u: this.unit(it) } : it));
  }

  /** Documentul cu toate unitățile, rezolvate (referințele h înlocuite cu unitatea). */
  doc(hash) {
    const d = this.blob(hash);
    d.items = this.resolveItems(courtLabels(d.items || []));
    return d;
  }
}

export function parseJson(s, dflt) {
  if (s == null || s === '') return dflt;
  try {
    return JSON.parse(s);
  } catch {
    return dflt;
  }
}

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
