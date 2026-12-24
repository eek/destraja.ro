// Pe paginile actelor:
// - „Acest articol ar putea fi modificat”: proiectele aflate încă în Parlament care modifică un articol, din datele
//   deschise ale site-ului (/date/articole/<id pe Portalul Legislativ>.json, src/lib/articole.ts). Umple rezumatul „În
//   Parlament” și, când textul de pe pagină e cel de azi (data-proiecte), pune sub fiecare articol vizat un rând care se
//   deschide cu proiectele. Actele cu proiecte sunt în /date/articole.json, deci cerem doar fișierele care există;
// - o adresă cu #art-15, când articolul e pe altă pagină a textului, duce la el (data-cauta);
// - legătura de lângă numele unui articol se copiază la apăsare.
// Fără JavaScript textul se citește la fel. Servit ca /_static/acte-articole.js.
(function () {
  var me = document.currentScript;
  if (!me) return;
  var act = me.getAttribute('data-act') || '';
  var find = me.getAttribute('data-cauta');
  var ids = (me.getAttribute('data-portal-ids') || '').split(',').map(Number).filter(Boolean);

  // Id-ul din adresă: pe pagină, el sau unitatea care îl conține (art-5 pentru art-5/alin-3); altfel, pe pagina lui.
  function hashId() {
    try { return decodeURIComponent(location.hash.slice(1)); } catch (e) { return ''; }
  }
  function toHash() {
    var id = hashId();
    if (!id || document.getElementById(id)) return;
    for (var up = id; up; up = up.slice(0, Math.max(0, up.lastIndexOf('/')))) {
      var at = document.getElementById(up);
      if (at) return at.scrollIntoView();
    }
    if (find && /^(?:art|anexa|titlul|capitolul|partea|cartea|sectiunea|pct|dispozitiv|opinie)(?:[-/]|$)/.test(id)) location.replace(find + '?articol=' + encodeURIComponent(id));
  }
  toHash();
  window.addEventListener('hashchange', toHash);
  // Rândurile cu proiecte împing textul în jos: cine a deschis un articol și n-a derulat încă e dus din nou la el.
  var moved = false;
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (t) { window.addEventListener(t, function () { moved = true; }, { passive: true, once: true }); });
  function again() {
    var at = !moved && document.getElementById(hashId());
    if (at) at.scrollIntoView({ behavior: 'instant' });
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-ancora]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || !navigator.clipboard) return;
    // Pe paginile textului de azi, adresa scurtă a actului rămâne bună și când articolul trece pe altă pagină.
    var base = find === act + '/text' ? act : location.pathname + location.search;
    navigator.clipboard.writeText(location.origin + base + a.getAttribute('href')).then(function () {
      var note = a.querySelector('[data-copiat]') || a.appendChild(el('span', 'ml-2 text-xs font-normal text-muted'));
      note.setAttribute('data-copiat', '');
      note.setAttribute('role', 'status');
      note.textContent = 'legătură copiată';
      setTimeout(function () { note.textContent = ''; }, 2000);
    }, function () {});
  });

  if (!ids.length || !window.fetch) return;

  var SITE = 'https://destraja.ro';
  var SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  function label(id) {
    // Articolele cu cifre romane (art. XXI din legile cu mai multe părți) rămân cu majuscule.
    return id.replace(/^art-([ivxlc]+)$/, function (_, r) { return 'art. ' + r.toUpperCase(); }).replace(/^art-/, 'art. ').replace(/\^(\d+)/, function (_, d) { return d.split('').map(function (c) { return SUP[c]; }).join(''); });
  }
  // Articolele cu cifre romane au pe pagină id-ul cu cifre arabe: art-xxi → art-21.
  function pageId(id) {
    var val = { i: 1, v: 5, x: 10, l: 50, c: 100 };
    return id.replace(/^art-([ivxlc]+)(?=$|\^)/, function (_, r) {
      return 'art-' + r.split('').reduce(function (n, c, i, a) { return n + (val[c] < (val[a[i + 1]] || 0) ? -val[c] : val[c]); }, 0);
    });
  }
  function textHref(k) {
    var id = pageId(k);
    return document.getElementById(id) ? '#' + encodeURIComponent(id) : find ? find + '?articol=' + encodeURIComponent(id) : null;
  }
  function num(id) {
    var m = /^art-(\d+)(?:\^(\d+))?/.exec(pageId(id));
    return m ? Number(m[1]) * 1000 + Number(m[2] || 0) : 1e9;
  }
  // „alin. (2^5)”, „lit. m^1)” din textul proiectelor → „alin. (2⁵)”, „lit. m¹)”.
  function sup(t) {
    return String(t).replace(/([0-9a-z)])\^(\d+)/g, function (_, a, d) { return a + d.split('').map(function (c) { return SUP[c]; }).join(''); });
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function dateRo(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? m[3] + '.' + m[2] + '.' + m[1] : iso;
  }
  function plural(n, one, many) {
    return n === 1 ? one : n + (n % 100 >= 20 || n % 100 === 0 ? ' de ' : ' ') + many;
  }
  // Data de azi la București, ca termenele trecute de la ultima publicare a site-ului să nu mai apară.
  var today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());

  function billItem(b) {
    var li = el('li', 'border-t border-line pt-3 first:border-0 first:pt-0');
    var head = el('p', 'flex flex-wrap items-baseline gap-x-2 gap-y-1');
    var a = el('a', 'font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2', b.id);
    a.href = /^https?:/.test(b.url) ? b.url : SITE + b.url;
    head.appendChild(a);
    head.appendChild(el('span', b.adopted ? 'rounded-full bg-risk-amber-soft px-2 py-0.5 text-xs font-semibold text-risk-amber-text' : 'text-muted', b.adopted ? 'Adoptat, încă nu e lege' : b.status));
    li.appendChild(head);
    li.appendChild(el('p', 'mt-1 text-[15px] leading-6 text-body', b.title));
    if (b.next && b.next.date >= today) li.appendChild(el('p', 'mt-1 text-sm leading-6 text-muted', (b.next.label || 'Termen') + ': ' + dateRo(b.next.date)));
    if (b.instructions && b.instructions.length) {
      var q = el('p', 'mt-1 text-xs leading-5 text-muted');
      q.textContent = 'În proiect (' + (b.form || 'textul proiectului') + '): „' + sup(b.instructions.join(' … ')) + '”';
      li.appendChild(q);
    }
    return li;
  }

  // Lista proiectelor unui articol: întâi cele care se mișcă; cele vechi, blocate la comisii, strânse la final.
  function billList(bills) {
    var frag = document.createDocumentFragment();
    var live = bills.filter(function (b) { return !b.stalled; });
    var old = bills.filter(function (b) { return b.stalled; });
    if (live.length) {
      var ul = el('ul', 'mt-3 space-y-3');
      live.forEach(function (b) { ul.appendChild(billItem(b)); });
      frag.appendChild(ul);
    }
    if (old.length) {
      var d = el('details', live.length ? 'mt-3 border-t border-line pt-3' : 'mt-3');
      var oldest = Math.min.apply(null, old.map(function (b) { return b.year || 9999; }));
      d.appendChild(el('summary', 'cursor-pointer text-muted', (live.length ? 'Încă ' : '') + plural(old.length, 'un proiect vechi', 'proiecte vechi') + ', rămas' + (old.length === 1 ? '' : 'e') + ' la comisii sau nevotat' + (old.length === 1 ? '' : 'e') + (oldest < 9999 ? ' (înregistrat' + (old.length === 1 ? '' : 'e') + ' din ' + oldest + ')' : '')));
      var ul2 = el('ul', 'mt-3 space-y-3');
      old.forEach(function (b) { ul2.appendChild(billItem(b)); });
      d.appendChild(ul2);
      frag.appendChild(d);
    }
    return frag;
  }
  function liveCount(bills) {
    return bills.filter(function (b) { return !b.stalled; }).length;
  }

  function panel(unit, bills) {
    var adopted = bills.filter(function (b) { return b.adopted; }).length;
    var live = liveCount(bills);
    var d = el('details', 'acte-articol mt-3 rounded-xl border border-line bg-sunken px-4 py-3 text-sm');
    var s = el('summary', 'cursor-pointer font-semibold text-ink');
    s.textContent = live
      ? 'Acest articol ar putea fi modificat: ' + plural(live, 'un proiect', 'proiecte') + ' în Parlament' + (adopted ? ', ' + (adopted === 1 ? 'unul adoptat' : adopted + ' adoptate') + ' și nepromulgat' + (adopted === 1 ? '' : 'e') : '') + (live < bills.length ? ' (și ' + plural(bills.length - live, 'unul vechi', 'vechi') + ')' : '')
      : 'Vizat de ' + plural(bills.length, 'un proiect vechi', 'proiecte vechi') + ', rămas' + (bills.length === 1 ? '' : 'e') + ' în Parlament';
    if (!live) s.className = 'cursor-pointer text-muted';
    d.appendChild(s);
    d.appendChild(billList(bills));
    d.appendChild(el('p', 'mt-3 text-xs leading-5 text-muted', 'Găsite automat în textul proiectelor; un proiect poate schimba doar o parte a articolului. Mai multe proiecte pe același articol nu înseamnă că se contrazic. Un proiect schimbă articolul abia după ce e adoptat, promulgat și publicat în Monitorul Oficial.'));
    return d;
  }

  function summary(box, units) {
    var keys = Object.keys(units).sort(function (x, y) { return num(x) - num(y); });
    var bills = {};
    keys.forEach(function (k) { units[k].forEach(function (b) { bills[b.slug] = b; }); });
    var nBills = Object.keys(bills).length;
    var nLive = Object.keys(bills).filter(function (k) { return !bills[k].stalled; }).length;
    var h = el('h2', 'font-display text-2xl font-normal text-ink sm:text-3xl', 'În Parlament');
    h.id = 'in-parlament-titlu';
    box.appendChild(h);
    var lead = nLive
      ? plural(nLive, 'Un proiect aflat', 'proiecte aflate') + ' acum în Parlament ' + (nLive === 1 ? 'modifică' : 'modifică') + ' articole din acest act' + (nBills > nLive ? '; încă ' + plural(nBills - nLive, 'un proiect vechi a rămas', 'proiecte vechi au rămas') + ' la comisii sau nevotat' + (nBills - nLive === 1 ? '' : 'e') : '') + '.'
      : plural(nBills, 'Un proiect vechi', 'proiecte vechi') + ', rămas' + (nBills === 1 ? '' : 'e') + ' la comisii sau nevotat' + (nBills === 1 ? '' : 'e') + ', ' + (nBills === 1 ? 'modifică' : 'modifică') + ' articole din acest act.';
    box.appendChild(el('p', 'mt-3 text-lg leading-8 text-ink', lead + ' ' + plural(keys.length, 'Un articol vizat', 'articole vizate') + '.'));
    box.appendChild(el('p', 'text-sm leading-6 text-muted', 'Le găsim automat în textul proiectelor, la Senat și la Cameră. Întâi proiectele adoptate, apoi cele mai avansate în procedură; cele vechi, înregistrate acum doi ani sau mai demult și rămase la comisii, stau la urmă.'));
    // Un act cu multe articole vizate (Codul fiscal: peste 100) arată întâi articolele cu cele mai multe proiecte;
    // restul, ca legături scurte spre textul în vigoare.
    var top = keys.length <= 10 ? keys : keys.slice().sort(function (x, y) { return liveCount(units[y]) - liveCount(units[x]) || units[y].length - units[x].length || num(x) - num(y); }).slice(0, 8);
    if (top !== keys) box.appendChild(el('h3', 'mt-6 text-base font-semibold text-ink', 'Articolele cu cele mai multe proiecte'));
    var ul = el('ul', 'mt-4 space-y-2');
    top.forEach(function (k) {
      var li = el('li', '');
      var d = el('details', 'rounded-xl border border-line bg-surface px-4 py-3 text-sm');
      var s = el('summary', 'cursor-pointer');
      s.appendChild(el('span', 'font-semibold text-ink', label(k)));
      var lv = liveCount(units[k]);
      s.appendChild(document.createTextNode(' · ' + (lv ? plural(lv, 'un proiect', 'proiecte') + (lv < units[k].length ? ' și ' + plural(units[k].length - lv, 'unul vechi', 'vechi') : '') : plural(units[k].length, 'un proiect vechi', 'proiecte vechi'))));
      d.appendChild(s);
      d.appendChild(billList(units[k]));
      var href = textHref(k);
      if (href) {
        var p = el('p', 'mt-3');
        var a = el('a', 'text-link underline decoration-1 underline-offset-4 hover:decoration-2', 'Textul articolului');
        a.href = href;
        p.appendChild(a);
        d.appendChild(p);
      }
      li.appendChild(d);
      ul.appendChild(li);
    });
    box.appendChild(ul);
    if (top !== keys) {
      var all = el('details', 'mt-4 text-sm');
      all.appendChild(el('summary', 'cursor-pointer font-semibold text-ink', 'Toate cele ' + plural(keys.length, 'un articol', 'articole') + ' vizate'));
      all.appendChild(el('p', 'mt-2 text-muted', 'Fiecare legătură duce la articol, unde vezi și proiectele.'));
      var wrap = el('ul', 'mt-3 flex flex-wrap gap-2');
      keys.forEach(function (k) {
        var li = el('li', '');
        var to = textHref(k);
        var chip = el(to ? 'a' : 'span', 'inline-flex items-baseline gap-1 rounded-md border border-line bg-surface px-2 py-1 text-ink' + (to ? ' hover:bg-sunken' : ''));
        if (to) chip.href = to;
        chip.appendChild(document.createTextNode(label(k)));
        chip.appendChild(el('span', 'text-xs text-muted', '· ' + units[k].length));
        if (!liveCount(units[k])) chip.className += ' text-muted';
        li.appendChild(chip);
        wrap.appendChild(li);
      });
      all.appendChild(wrap);
      box.appendChild(all);
    }
    box.hidden = false;
    var salt = document.querySelector('[data-articole-salt]');
    if (salt) salt.hidden = false;
  }

  function json(url) {
    return fetch(url, { credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }
  json('/date/articole.json').then(function (index) {
    var known = ((index && index.acts) || []).map(function (a) { return a.portal_id; });
    return Promise.all(ids.filter(function (id) { return known.indexOf(id) >= 0; }).map(function (id) { return json('/date/articole/' + id + '.json'); }));
  }).then(function (files) {
    var units = {};
    files.forEach(function (f) {
      if (!f || !f.units) return;
      Object.keys(f.units).forEach(function (k) {
        var list = units[k] || (units[k] = []);
        f.units[k].forEach(function (b) {
          if (!list.some(function (x) { return x.slug === b.slug; })) list.push(b);
        });
      });
    });
    if (!Object.keys(units).length) return;
    var box = document.querySelector('[data-articole-rezumat]');
    if (box) summary(box, units);
    if (!me.hasAttribute('data-proiecte')) return again();
    Object.keys(units).forEach(function (k) {
      var sec = document.getElementById(pageId(k));
      if (!sec || sec.tagName !== 'SECTION' || sec.querySelector(':scope > .acte-articol')) return;
      var h = sec.querySelector(':scope > h3');
      var p = panel(k, units[k]);
      if (h && h.nextSibling) sec.insertBefore(p, h.nextSibling);
      else sec.appendChild(p);
    });
    again();
  });
})();
