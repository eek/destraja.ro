// Scripturile care rulează în browser pe paginile actelor: antetul (meniuri, Esc, „/”) și proiectele de sub articole.
//   node --test acte-server/test/browser.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { headerScript } from '../tools/template.mjs';

// Un document minimal: cât le trebuie celor două scripturi, fără browser.

class El {
  constructor(tag, attrs = {}, kids = []) {
    Object.assign(this, { tagName: tag.toUpperCase(), attrs: { ...attrs }, kids, on: {}, parentNode: null, hidden: 'hidden' in attrs, innerHTML: '' });
    for (const k of kids) k.parentNode = this;
    const cls = new Set((attrs.class || '').split(' ').filter(Boolean));
    this.classList = { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) };
  }
  getAttribute(k) { return this.attrs[k] ?? null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  hasAttribute(k) { return k in this.attrs; }
  is(sel) {
    return sel.split(',').some((s) => {
      const tag = /^[a-z]+/.exec(s.trim())?.[0];
      return (!tag || tag.toUpperCase() === this.tagName) && [...s.matchAll(/\[([a-z-]+)(?:="([^"]*)")?\]/g)].every(([, k, v]) => k in this.attrs && (v === undefined || this.attrs[k] === v));
    });
  }
  all() { return [this, ...this.kids.flatMap((k) => k.all())]; }
  querySelectorAll(sel) { return this.all().slice(1).filter((e) => e.is(sel.split(' ').at(-1))); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  closest(sel) { return this.is(sel) ? this : (this.parentNode?.closest(sel) ?? null); }
  contains(e) { return this.all().includes(e); }
  addEventListener(t, f) { (this.on[t] ??= []).push(f); }
  fire(type, more = {}) {
    const e = { type, target: this, preventDefault() { this.prevented = true; }, ...more };
    for (let at = this; at; at = at.parentNode) for (const f of at.on[type] ?? []) f(e);
    return e;
  }
  focus() { this.doc.activeElement = this; }
  select() {}
  click() { this.fire('click'); }
}

function headerPage({ search = false } = {}) {
  const group = (key) => new El('li', {}, [new El('button', { 'data-top': 'true', 'aria-expanded': 'false', 'aria-controls': `meniu-${key}` }, [new El('svg')]), new El('div', { id: `meniu-${key}`, class: 'invisible opacity-0 -translate-y-1' }, [new El('a'), new El('a')])]);
  const mobile = new El('button', { 'aria-controls': 'meniu-mobil', 'aria-expanded': 'false' });
  const input = new El('input');
  const body = new El('body', {}, [new El('header', {}, [group('mo'), group('date'), mobile, new El('nav', { id: 'meniu-mobil', hidden: '' })]), new El('main', {}, search ? [input] : [])]);
  const document = new El('html', {}, [body]);
  Object.assign(document, { documentElement: document, activeElement: body, getElementById: (id) => document.all().find((e) => e.attrs.id === id) ?? null });
  for (const e of document.all()) e.doc = document;
  const location = { href: '' };
  const matchMedia = () => ({ matches: false, addEventListener() {} });
  new Function('document', 'location', 'matchMedia', 'localStorage', headerScript('<svg></svg>'))(document, location, matchMedia, { getItem: () => null });
  const button = (key) => document.all().find((e) => e.attrs['aria-controls'] === `meniu-${key}`);
  return { document, body, location, input, button, open: () => ['mo', 'date'].filter((k) => button(k).attrs['aria-expanded'] === 'true' && document.getElementById(`meniu-${k}`).classList.contains('visible')) };
}

test('antetul: meniurile de pe desktop se deschid la click, unul odată, și se închid la Esc sau la un click în afară', () => {
  const h = headerPage();
  h.button('mo').click();
  assert.deepEqual(h.open(), ['mo']);
  h.button('date').click();
  assert.deepEqual(h.open(), ['date']);
  h.body.fire('keydown', { key: 'Escape' });
  assert.deepEqual(h.open(), []);
  h.button('mo').click();
  h.document.querySelector('main').fire('pointerdown');
  assert.deepEqual(h.open(), []);
  // Săgeata în jos intră în meniu; Esc de acolo se întoarce la buton.
  h.button('date').fire('keydown', { key: 'ArrowDown' });
  assert.deepEqual([h.open(), h.document.activeElement.tagName], [['date'], 'A']);
  h.document.activeElement.fire('keydown', { key: 'Escape' });
  assert.deepEqual([h.open(), h.document.activeElement], [[], h.button('date')]);
});

test('antetul: „/” pune cursorul în căutarea paginii sau deschide /cauta, dar nu când scrii', () => {
  const act = headerPage();
  assert.ok(act.body.fire('keydown', { key: '/' }).prevented);
  assert.equal(act.location.href, 'https://destraja.ro/cauta');
  const list = headerPage({ search: true });
  list.body.fire('keydown', { key: 'k', metaKey: true });
  assert.equal(list.document.activeElement, list.input);
  list.location.href = '';
  assert.ok(!list.input.fire('keydown', { key: '/' }).prevented);
  assert.equal(list.location.href, '');
});

test('antetul: meniul de pe telefon se închide la Esc', () => {
  const h = headerPage();
  h.button('mobil').click();
  assert.equal(h.document.getElementById('meniu-mobil').hidden, false);
  h.body.fire('keydown', { key: 'Escape' });
  assert.equal(h.document.getElementById('meniu-mobil').hidden, true);
  assert.equal(h.document.activeElement, h.button('mobil'));
});
