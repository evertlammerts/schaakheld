/* Minimal DOM shim so the UI script can run headless under jsc (or node via cat-pipe). */
if (typeof print === 'undefined') var print = console.log;
var elc = 0;
/* Een apparaat heeft zijn eigen DOM, opslag en adresbalk. De nep-server, de
   relay, de klok en de crypto zijn van de wereld en dus gedeeld: twee
   apparaten praten met dezelfde server, net als echt. */
var __LEEG = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
function __tags() { return /<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g; }
function __attrs(s) {
  const attrs = {}, ar = /([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let a;
  while ((a = ar.exec(s || '')) !== null) attrs[a[1].toLowerCase()] = a[2] != null ? a[2] : a[3] != null ? a[3] : a[4] != null ? a[4] : '';
  return attrs;
}
/* commentaar telt niet als opmaak; zelfde lengte, dus posities blijven kloppen */
function __zonderCommentaar(html) { return String(html).replace(/<!--[^]*?-->/g, function (m) { return ' '.repeat(m.length); }); }
/* de inhoud van het element waarvan de open-tag bij `vanaf` eindigt, tot zijn eigen sluittag */
function __binnenVan(html, tag, vanaf) {
  let diepte = 1, t;
  const re = new RegExp('<' + tag + '\\b|</' + tag + '\\s*>', 'gi');
  re.lastIndex = vanaf;
  while ((t = re.exec(html)) !== null) {
    diepte += t[0][1] === '/' ? -1 : 1;
    if (diepte === 0) return html.slice(vanaf, t.index);
  }
  return html.slice(vanaf);
}
function __ontsnap(t) {
  return t.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); })
    .replace(/&#x([0-9a-f]+);/gi, function (m, n) { return String.fromCharCode(parseInt(n, 16)); }).replace(/&amp;/g, '&');
}
function maakDocument(vast) {
  const els = {};
  const body = makeEl('body');
  function verborgenAttrs(attrs) {
    return /(^|\s)hidden(\s|$)/.test(attrs.class || '') || 'hidden' in attrs || /display\s*:\s*none/.test(attrs.style || '');
  }
  function verborgenZelf(el) {
    return el._cls.has('hidden') || el.style.display === 'none' || !!(el._attrs && 'hidden' in el._attrs);
  }
  /* Een element in vers geschreven HTML is in een echte browser een nieuwe
     knoop: zonder luisteraars, met de klassen, data en inhoud uit de opmaak.
     Elk element met een id wordt dus opnieuw gemaakt; wie het oude nog vasthoudt,
     houdt een losse knoop vast, net als echt. */
  function bouw(html) {
    const schoon = __zonderCommentaar(html), re = __tags();
    let m;
    while ((m = re.exec(schoon)) !== null) {
      if (m[1]) continue;
      const tag = m[2].toLowerCase(), attrs = __attrs(m[3]);
      if (!attrs.id) continue;
      const k = makeEl(attrs.id);
      k._tag = tag;
      k._attrs = attrs;
      if (attrs.class) k.className = attrs.class;
      for (const n in attrs) {
        if (n.indexOf('data-') === 0) k.dataset[n.slice(5).replace(/-([a-z])/g, (x, c) => c.toUpperCase())] = attrs[n];
      }
      if ('disabled' in attrs) k.disabled = true;
      if ('value' in attrs) k.value = attrs.value;
      if (!__LEEG.test(tag) && !m[4]) k._html = __binnenVan(html, tag, re.lastIndex);
      els[attrs.id] = k;
    }
  }
  function makeEl(id) {
  const el = { id, children: [], style: {}, dataset: {}, _ev: {}, _html: '', _text: '',
    _cls: new Set(), disabled: false, value: '' };
  el.classList = {
    add(...c) { c.forEach(x => el._cls.add(x)); },
    remove(...c) { c.forEach(x => el._cls.delete(x)); },
    toggle(c, f) {
      if (f === undefined) { el._cls.has(c) ? el._cls.delete(c) : el._cls.add(c); }
      else { f ? el._cls.add(c) : el._cls.delete(c); }
      return el._cls.has(c);
    },
    contains(c) { return el._cls.has(c); }
  };
  Object.defineProperty(el, 'className', {
    get: () => [...el._cls].join(' '),
    set: v => { el._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  });
  Object.defineProperty(el, 'innerHTML', {
    get: () => el._html,
    set: v => { el._html = String(v); el._text = ''; el._qsa = null; el.children = []; bouw(el._html); }
  });
  Object.defineProperty(el, 'textContent', {
    get: () => el._text || el._html.replace(/<[^>]*>/g, ''),
    set: v => { el._text = String(v); el._html = String(v); el._qsa = null; el.children = []; }
  });
  el.appendChild = c => {
    if (c._ouder) c._ouder.children = c._ouder.children.filter(x => x !== c);
    c._ouder = el;
    c._los = false;
    el.children.push(c);
    return c;
  };
  el.querySelectorAll = sel => zoekIn([el], sel);
  el.querySelector = sel => zoekIn([el], sel)[0] || null;
  el.addEventListener = (t, fn) => { (el._ev[t] || (el._ev[t] = [])).push(fn); };
  el.style.setProperty = function (naam, waarde) { el.style[naam] = waarde; };
  el.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 20, width: 40, height: 40 });
  el.remove = () => {
    if (el._ouder) el._ouder.children = el._ouder.children.filter(x => x !== el);
    el._ouder = null;
    el._los = true;
  };
  el.closest = () => makeEl('closest' + (elc++));
  /* showToast vervangt de toast door een kloon; zonder dit las een test de oude */
  el.replaceWith = n => {
    if (n && n.id && els[n.id] === el) els[n.id] = n;
    if (el._ouder) { el._ouder.children = el._ouder.children.map(x => x === el ? n : x); n._ouder = el._ouder; el._ouder = null; }
    el._los = true;
  };
  el.scrollIntoView = () => { __scrolls.push({ el: id }); };
  el.focus = () => {};
  el.select = () => { el.selectionStart = 0; el.selectionEnd = String(el.value).length; };
  el.cloneNode = () => {
    const n = makeEl(id);
    n._tag = el._tag;
    n._attrs = el._attrs;
    n.className = el.className;
    return n;
  };
    el.getContext = () => ({ clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, fillRect() {} });
    return el;
  }
  /* querySelectorAll over wat de app als HTML schreef: de knoppen die ze daarna
     via een klasse of data-attribuut bindt (niveaus, opties, openingen) zijn zo
     dezelfde objecten die een test aantikt. Alleen enkelvoudige selectors
     (tag, #id, .klasse, [attr], [attr="v"], en lijsten met komma's). */
  /* Elk element zonder id hoort bij het binnenste element met een id om zich
     heen: daar wordt het een keer gemaakt, en elke zoekvraag (via dat element,
     een ouder of het document) geeft hetzelfde object. Een element met een id
     telt met zijn huidige inhoud, niet met wat zijn ouder ooit schreef. */
  function eigen(host) {
    if (host._qsa && host._qsa.html === host._html) return host._qsa.items;
    const items = [], schoon = __zonderCommentaar(host._html), re = __tags();
    let m, overslaan = null;
    while ((m = re.exec(schoon)) !== null) {
      const tag = m[2].toLowerCase(), leeg = __LEEG.test(tag) || !!m[4];
      if (overslaan) {
        if (tag === overslaan.tag && !leeg) overslaan.diepte += m[1] ? -1 : 1;
        if (overslaan.diepte === 0) overslaan = null;
        continue;
      }
      if (m[1]) continue;
      const attrs = __attrs(m[3]);
      if (attrs.id) {
        if (!els[attrs.id]) bouw(m[0]);
        items.push({ id: attrs.id, pos: m.index });
        if (!leeg) overslaan = { tag, diepte: 1 };
        continue;
      }
      const k = makeEl('_q' + (elc++));
      k._tag = tag;
      k._attrs = attrs;
      k._host = host;
      k._pos = m.index;
      if (attrs.class) k.className = attrs.class;
      for (const n in attrs) {
        if (n.indexOf('data-') === 0) k.dataset[n.slice(5).replace(/-([a-z])/g, (x, c) => c.toUpperCase())] = attrs[n];
      }
      if ('disabled' in attrs) k.disabled = true;
      if ('value' in attrs) k.value = attrs.value;
      if (!leeg) k._html = __binnenVan(host._html, tag, re.lastIndex);
      k._eind = re.lastIndex + k._html.length;
      items.push({ k, pos: m.index });
    }
    host._qsa = { html: host._html, items };
    return items;
  }
  /* alle elementen in het element, in de volgorde van de pagina: wat de app
     met appendChild toevoegde, staat achter wat er al in stond */
  function knopen(host, diepte) {
    diepte = diepte || 0;
    const lijst = [];
    if (diepte > 40) return lijst;
    const open = [];
    const sluit = function (tot) {
      while (open.length && open[open.length - 1]._eind <= tot) aangehangen(open.pop(), lijst, diepte);
    };
    for (const it of eigen(host)) {
      sluit(it.pos);
      if (it.k) {
        lijst.push(it.k);
        if (it.k.children.length) open.push(it.k);
        continue;
      }
      const k = els[it.id];
      lijst.push(k);
      for (const x of knopen(k, diepte + 1)) lijst.push(x);
    }
    sluit(Infinity);
    aangehangen(host, lijst, diepte);
    return lijst;
  }
  function aangehangen(el, lijst, diepte) {
    for (const c of el.children || []) {
      lijst.push(c);
      for (const x of knopen(c, diepte + 1)) lijst.push(x);
    }
  }
  /* Waar een element hangt: de keten van ouders tot de pagina, en of iets op
     die weg verborgen is. Een element met een id hangt in het binnenste
     element waarvan de HTML het noemt; een element zonder id in het element
     waarin de app het schreef, en alleen als geen element met een id ertussen
     zit (dan is dat zijn echte ouder, en deze kopie oud). null: los. */
  function ouderVan(el) {
    if (el === body) return null;
    if (el._los) return { los: true };
    if (el._ouder) return { ouder: el._ouder, omhullend: [] };
    let host = null, pos = -1;
    if (el.id && els[el.id] === el) {
      const zoek = new RegExp('<[a-zA-Z][\\w-]*\\s[^>]*\\bid="' + el.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"');
      const naam = 'id="' + el.id + '"';
      const kandidaten = Object.keys(els).map(k => els[k]).concat([body])
        .filter(h => h !== el && h._html && h._html.indexOf(naam) >= 0 && zoek.test(schoonVan(h)));
      host = kandidaten.find(h => !kandidaten.some(g => g !== h && g !== body && els[g.id] === g &&
        h._html.indexOf('id="' + g.id + '"') >= 0)) || null;
      if (host) pos = schoonVan(host).search(zoek);
    } else if (el._host && el._host._qsa && el._host._qsa.html === el._host._html &&
      el._host._qsa.items.some(it => it.k === el)) {
      host = el._host;
      pos = el._pos;
    }
    if (!host) return { los: true };
    eigen(host);
    const stapel = [], schoon = schoonVan(host), re = __tags();
    let m;
    while ((m = re.exec(schoon)) !== null && m.index < pos) {
      const tag = m[2].toLowerCase();
      if (m[1]) {
        for (let i = stapel.length - 1; i >= 0; i--) if (stapel[i].tag === tag) { stapel.length = i; break; }
      } else if (!__LEEG.test(tag) && !m[4]) stapel.push({ tag, attrs: __attrs(m[3]), k: levend(host, m.index) });
    }
    /* staat er een element met een id tussen, dan is dat de echte ouder; noemt
       die het niet meer, dan is dit een oude kopie */
    if (stapel.some(t => t.attrs.id && els[t.attrs.id])) return { los: true };
    return { ouder: host, omhullend: stapel };
  }
  function schoonVan(h) {
    if (h._schoonVan !== h._html) { h._schoon = __zonderCommentaar(h._html); h._schoonVan = h._html; }
    return h._schoon;
  }
  /* het object van een element zonder id op die plek, als de app het al kent */
  function levend(host, pos) {
    if (!host._qsa || host._qsa.html !== host._html) return null;
    const it = host._qsa.items.find(x => x.k && x.k._pos === pos);
    return it ? it.k : null;
  }
  function tagVerborgen(t) {
    const live = t.attrs.id && els[t.attrs.id];
    if (live) return verborgenZelf(live);
    if (t.k) return verborgenZelf(t.k) || !!t.k._los;
    return verborgenAttrs(t.attrs);
  }
  /* de keten van ouders, binnenste eerst, of null als het element nergens meer hangt */
  function pad(el) {
    const keten = [], tags = [];
    let verborgen = verborgenZelf(el), nu = el;
    for (let i = 0; i < 60 && nu !== body; i++) {
      const o = ouderVan(nu);
      if (!o || o.los) return null;
      if (o.omhullend.some(tagVerborgen)) verborgen = true;
      for (const t of o.omhullend) tags.push(t.tag);
      for (let j = o.omhullend.length - 1; j >= 0; j--) if (o.omhullend[j].k) keten.push(o.omhullend[j].k);
      nu = o.ouder;
      keten.push(nu);
      if (nu !== body && verborgenZelf(nu)) verborgen = true;
    }
    return nu === body ? { keten, verborgen, tags } : null;
  }
  /* de tekst die een kind ziet: zonder tags, zonder verborgen delen, en met de
     huidige inhoud van elk element met een id (de app kan die later hebben
     veranderd). De tekening van Turbo staat er als 🐲: een kind ziet hem, al is hij geen tekst. */
  function zichtbareTekst(el) {
    if (el._tag === 'svg' && el._cls.has('turbo')) return '🐲';
    const delen = [];
    const html = el._html || el._text || '';
    if (el._html || !el._text) {
      const schoon = __zonderCommentaar(html), re = __tags();
      let m, vorig = 0, overslaan = null;
      while ((m = re.exec(schoon)) !== null) {
        const tag = m[2].toLowerCase();
        if (overslaan) {
          if (tag === overslaan.tag && !__LEEG.test(tag) && !m[4]) overslaan.diepte += m[1] ? -1 : 1;
          if (overslaan.diepte === 0) { overslaan = null; vorig = re.lastIndex; }
          continue;
        }
        delen.push(schoon.slice(vorig, m.index));
        vorig = re.lastIndex;
        if (m[1] || __LEEG.test(tag) || m[4]) continue;
        const attrs = __attrs(m[3]), live = (attrs.id && els[attrs.id]) || levend(el, m.index);
        if (!live && tag === 'svg' && /(^|\s)turbo(\s|$)/.test(attrs.class || '') && !verborgenAttrs(attrs) &&
          /^<use href="#draak(-klein)?"\/>/.test(schoon.slice(vorig))) delen.push(' 🐲 ');
        if (live && !verborgenZelf(live) && !live._los) delen.push(' ' + zichtbareTekst(live) + ' ');
        if (live || verborgenAttrs(attrs) || tag === 'svg') overslaan = { tag, diepte: 1 };
      }
      if (!overslaan) delen.push(schoon.slice(vorig));
    } else delen.push(el._text);
    for (const c of el.children || []) if (!verborgenZelf(c)) delen.push(' ' + zichtbareTekst(c) + ' ');
    return __ontsnap(delen.join(' ')).replace(/\s+/g, ' ').trim();
  }
  /* een element dat de app zelf maakte, heeft geen opmaak: dan tellen zijn id
     en zijn data zoals de app ze zette */
  function attrVan(k, naam) {
    if (k._attrs && naam in k._attrs) return k._attrs[naam];
    if (!k._attrs && naam === 'id') return k.id;
    if (naam.indexOf('data-') === 0) {
      const d = naam.slice(5).replace(/-([a-z])/g, (x, c) => c.toUpperCase());
      if (d in k.dataset) return String(k.dataset[d]);
    }
    return undefined;
  }
  function past(k, enkel) {
    const t = enkel.match(/^[a-zA-Z][\w-]*/);
    if (t && k._tag !== t[0].toLowerCase()) return false;
    const id = enkel.match(/#([\w-]+)/);
    if (id && attrVan(k, 'id') !== id[1]) return false;
    for (const c of enkel.match(/\.[\w-]+/g) || []) if (!k._cls.has(c.slice(1))) return false;
    for (const a of enkel.match(/\[[^\]]+\]/g) || []) {
      const am = a.match(/^\[\s*([\w-]+)\s*(?:=\s*["']?([^"'\]]*)["']?)?\s*\]$/);
      if (!am) return false;
      const v = attrVan(k, am[1].toLowerCase());
      if (v === undefined) return false;
      if (am[2] !== undefined && v !== am[2]) return false;
    }
    return true;
  }
  function zoekIn(hosts, sel) {
    const delen = String(sel).split(',').map(x => x.trim());
    if (delen.some(d => /\s|>|\+|~|:/.test(d))) return [];
    const uit = [];
    for (const h of hosts) for (const k of knopen(h)) if (delen.some(d => past(k, d)) && uit.indexOf(k) < 0) uit.push(k);
    return uit;
  }
  /* De vaste opmaak van de pagina (src/head.html): elk element met een id
     krijgt zijn klassen, data en tekst van daar, zodat een test ziet en
     aantikt wat een kind ziet. Een ouder houdt de opmaak van toen. */
  if (vast == null && typeof __VASTE_OPMAAK === 'string') vast = __VASTE_OPMAAK;
  if (vast) {
    bouw(vast);
    body._html = vast;
  }
  /* de zichtbare tekst van het element direct om dit element heen */
  function ouderTekst(el) {
    const o = el && ouderVan(el);
    if (!o || o.los) return '';
    const t = o.omhullend[o.omhullend.length - 1];
    return t && t.k ? zichtbareTekst(t.k) : zichtbareTekst(o.ouder);
  }
  return {
    __els: els,
    __pad: pad,
    __tekst: zichtbareTekst,
    __ouderTekst: ouderTekst,
    getElementById(id) { return els[id] || (els[id] = makeEl(id)); },
    createElement(tag) { const e = makeEl('_c' + (elc++)); e._tag = String(tag || '').toLowerCase(); return e; },
    /* de pagina zoals hij nu is, vanaf body: wat weggehaald is telt niet mee */
    querySelectorAll(sel) { return zoekIn([body], sel); },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    body,
    documentElement: makeEl('documentElement'),
    /* document-brede handlers echt bewaren, zodat fire(document, 'keydown', ...)
       in de flowtests de app-code raakt (Escape sluit een modal) */
    _ev: {},
    addEventListener(t, fn) { (this._ev[t] || (this._ev[t] = [])).push(fn); }
  };
}
/* in-memory localStorage so profile save/load and de CRDT-doc round-trip echt draaien */
function maakOpslag() {
  return {
    _m: {},
    get length() { return Object.keys(this._m).length; },
    key(i) { const k = Object.keys(this._m); return i >= 0 && i < k.length ? k[i] : null; },
    getItem(k) { return k in this._m ? this._m[k] : null; },
    setItem(k, v) { this._m[k] = String(v); },
    removeItem(k) { delete this._m[k]; }
  };
}
/* Zonder origin de pagina van de testwereld; met een origin (https://schaakdraak.app) een pagina op dat adres, zodat
   apps op twee adressen naast elkaar draaien. reload() telt alleen; maakApparaat maakt er een echte herstart van. */
function maakLocatie(origin, pad) {
  const loc = { protocol: 'file:', origin: 'https://test.local', pathname: '/schaakheld/', search: '', hash: '' };
  if (origin) {
    const m = /^([a-z][a-z0-9+.-]*:)\/\/(.*)$/.exec(origin);
    loc.protocol = m[1];
    loc.host = m[2];
    loc.hostname = m[2].replace(/:\d+$/, '');
    loc.origin = origin;
    loc.pathname = pad || '/';
  }
  loc.herladen = 0;
  loc.reload = function () { loc.herladen++; };
  loc.__history = { replaceState() { loc.hash = ''; } };
  return loc;
}
var document = maakDocument();
var __els = document.__els;
var window = globalThis;
var navigator = {};
/* het klembord van het apparaat: gedeeld door de apps in de wereld, zoals twee apps op één iPad. lezen: false is een
   browser die de app het klembord niet laat lezen. Aan het eind van elke test is het leeg en te lezen. */
function __klembord() {
  return { tekst: '', lezen: true,
    writeText(t) { this.tekst = String(t); return Promise.resolve(); },
    readText() { return this.lezen ? Promise.resolve(this.tekst) : Promise.reject(new Error('NotAllowedError')); } };
}
navigator.clipboard = __klembord();
var localStorage = maakOpslag();

/* TextEncoder/TextDecoder: jsc heeft ze niet; utf-8 via de escape-truc */
function TextEncoder() {}
TextEncoder.prototype.encode = function (s) {
  const e = unescape(encodeURIComponent(s)), out = new Uint8Array(e.length);
  for (let i = 0; i < e.length; i++) out[i] = e.charCodeAt(i);
  return out;
};
function TextDecoder() {}
TextDecoder.prototype.decode = function (bytes) {
  bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return decodeURIComponent(escape(s));
};

/* Nep-WebCrypto: deterministisch, rond-tript, en weigert een verkeerde
   sleutel; goed genoeg om alle koppel- en syncpaden headless te draaien.
   De echte AES-GCM/HKDF draait alleen in de browser. */
var __seed = 0x1234567;
function __ksBytes(s) { const b = []; for (let i = 0; i < s.length; i++) b.push(s.charCodeAt(i) & 255); return b; }
function __keyTag(k) { let t = 0; for (const b of __ksBytes(k)) t = (t * 31 + b) >>> 0; return t; }
/* Bytes uit een 32-bit sleutel via xorshift. Een LCG (h = h*a + c mod 2^32)
   geeft in zijn laagste byte alleen de laagste byte van de vorige stand door:
   alle uitvoer hing dan aan acht bits, en twee verschillende sleuteluitwisselingen
   leverden met kans 1/256 hetzelfde geheim. */
function __bytesUit(h, n) {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0;
    out[i] = h & 255;
  }
  return out;
}
function __nepBewaking(k, tekst) {
  const b = new Uint8Array(k.length + 1 + tekst.length);
  b.set(__ksBytes(k));
  b[k.length] = 124;
  b.set(tekst, k.length + 1);
  return __nepDigest(b).slice(0, 8);
}
function __nepDigest(bytes) {
  bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619) >>> 0;
  return __bytesUit(h, 32);
}
/* Nep-CPace: een publieke sleutel van 65 bytes is een punt van P-256. De app controleert elk binnenkomend deel op de
   echte kromme, dus elke x die de nep maakt, ligt erop (P-256 uit SEC 2). De nep onthoudt bij elke x uit welk punt en
   welke geheimen hij kwam: a(bG) en b(aG) geven zo dezelfde x, en twee verschillende G nooit. */
var __P256_P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
var __P256_B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
var __punten = {};
function __opKromme(b) {
  let x = 0n;
  for (let i = 0; i < b.length; i++) x = x << 8n | BigInt(b[i]);
  if (x >= __P256_P) return false;
  let g = ((x * x - 3n) * x + __P256_B) % __P256_P, e = (__P256_P - 1n) / 2n, r = 1n;
  for (; e; e >>= 1n, g = g * g % __P256_P) if (e & 1n) r = r * g % __P256_P;
  return r <= 1n;
}
function __puntNaar(pub, priv) {
  const x = __hexVan(pub.slice(1, 33)), bron = __punten[x] || { basis: x, geheimen: [] };
  const naar = { basis: bron.basis, geheimen: bron.geheimen.concat([priv.join(',')]).sort() };
  for (let i = 0; ; i++) {
    const uit = __nepDigest(new TextEncoder().encode(JSON.stringify(naar) + '/' + i));
    if (__opKromme(uit)) { __punten[__hexVan(uit)] = naar; return uit; }
  }
}
var crypto = {
  getRandomValues(arr) {
    for (let i = 0; i < arr.length; i++) {
      __seed ^= __seed << 13; __seed ^= __seed >>> 17; __seed ^= __seed << 5;
      arr[i] = __seed & 255;
    }
    return arr;
  },
  subtle: {
    digest(alg, bytes) {
      return Promise.resolve(__nepDigest(bytes).buffer);
    },
    /* een publieke sleutel van P-256 is 65 bytes en begint met 4; de echte Web Crypto weigert ook een punt dat niet
       op de kromme ligt */
    importKey(fmt, keyBytes, alg) {
      if (alg && alg.name === 'ECDH') {
        const b = Array.from(new Uint8Array(keyBytes));
        return b.length === 65 && b[0] === 4 ? Promise.resolve({ ecdhPub: b }) : Promise.reject(new Error('geen punt'));
      }
      return Promise.resolve({ k: Array.from(new Uint8Array(keyBytes)).join(',') });
    },
    deriveKey(params, key) { return Promise.resolve({ k: key.k + '|' + Array.from(params.info).join(',') }); },
    /* HKDF-bits: deterministisch uit sleutel plus info; ECDH-bits via __puntNaar, pub = priv in deze nep */
    deriveBits(params, key, bits) {
      if (params.name === 'ECDH') return Promise.resolve(__puntNaar(params.public.ecdhPub, key.ecdhPriv).buffer);
      const seed = key.k + '|' + Array.from(params.info).join(',');
      let h = 2166136261;
      for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
      return Promise.resolve(__bytesUit(h, bits / 8).buffer);
    },
    generateKey(alg) {
      const raw = new Uint8Array(65);
      crypto.getRandomValues(raw);
      raw[0] = 4;
      const arr = Array.from(raw);
      /* de publieke sleutel is het geheim maal het basispunt: zo geeft ECDH aan beide kanten dezelfde x, zoals echt */
      __punten[__hexVan(arr.slice(1, 33))] = { basis: 'G', geheimen: [arr.join(',')] };
      return Promise.resolve({ publicKey: { ecdhPub: arr }, privateKey: { ecdhPriv: arr } });
    },
    exportKey(fmt, key) { return Promise.resolve(new Uint8Array(key.ecdhPub).buffer); },
    /* HMAC: deterministisch uit sleutel en bericht; verify rekent na */
    sign(alg, key, data) {
      return Promise.resolve(__nepDigest(new TextEncoder().encode(key.k + '|' + Array.from(new Uint8Array(data)).join(','))).buffer);
    },
    verify(alg, key, sig, data) {
      return crypto.subtle.sign(alg, key, data).then(function (s) {
        const a = new Uint8Array(s), b = new Uint8Array(sig);
        return a.length === b.length && a.every(function (v, i) { return v === b[i]; });
      });
    },
    /* zoals AES-GCM 16 bytes meer dan de tekst: acht voor de sleutel en acht die de tekst bewaken, zodat een veranderde,
       ontbrekende of verwisselde byte het openen laat falen */
    encrypt(params, key, data) {
      data = data instanceof Uint8Array ? data : new Uint8Array(data);
      const ks = __ksBytes(key.k), tag = __keyTag(key.k), out = new Uint8Array(data.length + 16);
      for (let i = 0; i < 8; i++) out[i] = (tag >> ((i % 4) * 8)) & 255;
      for (let i = 0; i < data.length; i++) out[i + 8] = data[i] ^ ks[i % ks.length] ^ 170;
      out.set(__nepBewaking(key.k, data), data.length + 8);
      return Promise.resolve(out.buffer);
    },
    decrypt(params, key, data) {
      data = data instanceof Uint8Array ? data : new Uint8Array(data);
      const ks = __ksBytes(key.k), tag = __keyTag(key.k);
      if (data.length < 16) return Promise.reject(new Error('te kort'));
      for (let i = 0; i < 8; i++) {
        if (data[i] !== ((tag >> ((i % 4) * 8)) & 255)) return Promise.reject(new Error('verkeerde sleutel'));
      }
      const out = new Uint8Array(data.length - 16);
      for (let i = 0; i < out.length; i++) out[i] = data[i + 8] ^ ks[i % ks.length] ^ 170;
      const bewaking = __nepBewaking(key.k, out);
      for (let i = 0; i < 8; i++) if (data[out.length + 8 + i] !== bewaking[i]) return Promise.reject(new Error('veranderd'));
      return Promise.resolve(out.buffer);
    }
  }
};

/* Nep-fetch met dezelfde semantiek als de Go-server (koppelcodes eenmalig,
   profielblobs met bearer secret, kamers en wederzijdse paren), zodat de
   flows end-to-end testbaar zijn. */
var __server = { links: {}, profiles: {}, wsrooms: {}, pending: {}, buses: {}, potjes: {}, dozen: {}, doosVenster: null, klok: 0, teller: 0 };
/* zoals -origin in server.go: de standaardOrigins en het adres van de testwereld. Een verzoek of een lijn met een andere
   Origin krijgt 403 en geen handler; zonder Origin (de app in de globale scope van de flowsuite) gaat alles door. Een
   test die meer toestaat, zet het in __server.origins; aan het eind van elke test staat de lijst weer zo. */
var __ORIGINS = ['https://evert.lammerts.online', 'https://schaakheld.app', 'https://schaakdraak.app', 'schaakheld://app', 'https://test.local'];
__server.origins = __ORIGINS.slice();
function __originMag(o) { return !o || __server.origins.indexOf(o) >= 0; }
/* grenzen en TTL uit bus.go, room.go en server.go. De nep-server meet tijd op
   de klok van de wereld, zoals de Go-server op die van zijn eigen machine: de
   datum van de test als die vastgezet is (die loopt met de virtuele klok mee en
   kan dagen verspringen), anders de virtuele klok van de timers; __server.klok
   schuift hem vooruit zodat een test een bus, een kamer of een koppelcode kan
   laten verlopen */
var BUS_TTL = 10 * 60000, MAX_BUSES = 512, MAX_BUS_BLOB = 4 << 10, MAX_BUS_CHECK = 64;
var POTJE_TTL = 30 * 24 * 3600000, MAX_POTJES = 1024;
var LINK_TTL = 10 * 60000, MAX_LINKS = 8192;
var PROFIEL_TTL = 365 * 24 * 3600000, ONBEVESTIGD_TTL = 24 * 3600000, MAX_PROFIELEN = 65536;
/* standaardWissenPerDag in adres.go: de nep-server kent maar een adres */
var WIS_FOUT_MAX = 20;
/* verhuis.go en adres.go: een doos leeft een dag, hoogstens 4 MiB, 64 tegelijk, en een adres zet er 10 per venster van een
   dag; de nep-server kent maar een adres, en elke regel begint met een leeg venster (orakelBlok) */
var VERHUIS_TTL = 24 * 3600000, MAX_VERHUIS = 64, MAX_VERHUIS_BLOB = 4 << 20, VERHUIS_PER_DAG = 10;
var KAMER_STILTE = 12 * 3600000, KAMER_STIL = 15 * 60000, KAMER_MAX = 3 * 3600000, POTJE_STIL = 12 * 3600000, POTJE_MAX = 48 * 3600000, MAX_KAMERS = 64, KAMER_RUST = 3000, MAX_WS_BYTES = 4 << 10;
function __busNu() { return (typeof __datumBasis !== 'undefined' && __datumBasis !== null ? Date.now() : __klok) + __server.klok; }
function __veegBussen() {
  for (var id in __server.buses) if (__server.buses[id].tot <= __busNu()) delete __server.buses[id];
}
function __veegPotjes() {
  for (var id in __server.potjes) if (__server.potjes[id].tot <= __busNu()) delete __server.potjes[id];
}
function __veegDozen() {
  for (var id in __server.dozen) if (__server.dozen[id].tot <= __busNu()) delete __server.dozen[id];
}
function __hexVan(bytes) {
  var hex = '';
  for (var i = 0; i < bytes.length; i++) hex += (bytes[i] >> 4).toString(16) + (bytes[i] & 15).toString(16);
  return hex;
}
function __sha256hex(tekst) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(tekst)).then(function (d) {
    return __hexVan(new Uint8Array(d));
  });
}
/* zoals versie in bus.go, maar zonder belofte: vergelijken en opslaan horen in
   een stap, anders kan een tweede schrijver ertussen en winnen ze allebei */
function __versie(blob) { return __hexVan(__nepDigest(new TextEncoder().encode(blob))); }
/* zoals busGeldig na readJSON: de velden zijn tekst (null of weg telt als
   leeg) en de grens telt bytes, zoals len in Go */
function __busGeldig(body, hex) {
  const tekst = v => v == null || typeof v === 'string';
  return tekst(body.bus) && tekst(body.bewijs) && tekst(body.blob) &&
    /^[a-f0-9]{64}$/.test(body.bus) && hex === body.bus && /^[A-Za-z0-9_-]{8,64}$/.test(body.bewijs) &&
    new TextEncoder().encode(body.blob == null ? '' : body.blob).length <= MAX_BUS_BLOB;
}
/* een herstart van de server: alles wat alleen in het geheugen staat is weg
   en elke open lijn breekt; de profielen en potjesbussen op schijf blijven */
function __herstartServer() {
  for (const id in __server.wsrooms) {
    const rm = __server.wsrooms[id];
    for (const tok in rm.seats) if (rm.seats[tok] && rm.seats[tok].verbreek) rm.seats[tok].verbreek();
  }
  __server.links = {};
  __server.wsrooms = {};
  __server.pending = {};
  __server.buses = {};
  /* de potjesbussen staan op schijf, zoals in bus.go: wat niet verlopen is
     blijft */
  __veegPotjes();
}
/* een geplande herstart, zoals de stop en de overdracht in overdracht.go: elke
   open lijn van een kamer gaat dicht met 1012 en de reden herstart, en elke
   tabel blijft */
function __herstartServerNetjes() {
  for (const id in __server.wsrooms) {
    const rm = __server.wsrooms[id];
    for (const tok in rm.seats) if (rm.seats[tok] && rm.seats[tok].readyState === 1) rm.seats[tok]._sluit(1012, 'herstart', true);
  }
}
/* alleen de potjesbussen kwijt, zoals een verloren map potjes: voor een
   apparaat dat zijn staat terug moet schrijven */
function __potjesKwijt() { __server.potjes = {}; }
/* zoals verwijderKamerLocked in room.go: een kamer die weg gaat, sluit zijn
   verbindingen met 1008 en "onbekend", zoals een kamer die er niet is */
function __wisKamer(id) {
  const rm = __server.wsrooms[id];
  delete __server.wsrooms[id];
  for (const tok in rm.seats) {
    const so = rm.seats[tok];
    rm.seats[tok] = null;
    if (so && so.readyState === 1) so._sluit(1008, 'onbekend', true);
  }
}
function __serverBericht(data) {
  let m;
  try { m = JSON.parse(data); } catch (e) { return false; }
  return !!m && typeof m === 'object' && (m.t === 'stoel' || m.t === 'welkom' || m.t === 'peer');
}

/* zoals room.go: een kamer heeft een potje zodra beide stoeltjes ooit
   verbonden waren; stil is pas stil als er niemand verbonden is */
function __heeftPotje(rm) { return rm.order.every(tok => rm.joined[tok]); }
function __kamerBezet(rm) { return rm.order.some(tok => rm.seats[tok] && rm.seats[tok].readyState === 1); }
function __veegKamers() {
  const nu = __busNu();
  for (const id in __server.wsrooms) {
    const rm = __server.wsrooms[id];
    const potje = __heeftPotje(rm);
    /* ook met iemand erin: twaalf uur geen bericht en niemand die verbond is voorbij */
    if (nu - rm.created >= (potje ? POTJE_MAX : KAMER_MAX) || (__kamerBezet(rm) && nu - rm.bericht >= KAMER_STILTE)) { __wisKamer(id); continue; }
    if (nu - rm.touched < (potje ? POTJE_STIL : KAMER_STIL)) continue;
    if (!__kamerBezet(rm)) __wisKamer(id);
  }
}
/* zoals evictRoomLocked: alleen een kamer zonder iemand erin en ouder dan
   KAMER_RUST wijkt, eerst een zonder potje, dan de langst stille */
function __maakPlaats() {
  const nu = __busNu();
  let weg = null;
  for (const id in __server.wsrooms) {
    const rm = __server.wsrooms[id], w = weg && __server.wsrooms[weg];
    if (__kamerBezet(rm) || nu - rm.created < KAMER_RUST) continue;
    if (!w || (__heeftPotje(rm) !== __heeftPotje(w) ? !__heeftPotje(rm) : rm.touched < w.touched)) weg = id;
  }
  if (weg) __wisKamer(weg);
  return !!weg;
}
function __nieuwToken() { return 'tok' + (++__server.teller) + 'x'.repeat(16); }
function __nieuweKamer() {
  __veegKamers();
  if (Object.keys(__server.wsrooms).length >= MAX_KAMERS && !__maakPlaats()) return null;
  const id = 'kamer' + (++__server.teller) + 'k'.repeat(12);
  const host = __nieuwToken(), gast = __nieuwToken(), nu = __busNu();
  __server.wsrooms[id] = { seats: {}, order: [host, gast], joined: {}, created: nu, touched: nu, bericht: nu };
  __server.wsrooms[id].seats[host] = null;
  __server.wsrooms[id].seats[gast] = null;
  return { id, host, gast };
}
var fetch = function (url, opts) {
  opts = opts || {};
  return new Promise(function (resolve) {
    const m = opts.method || 'GET';
    const path = url.replace(/^[a-z]+:\/\/[^\/]+/, '');
    const hdrs = opts.headers || {};
    const auth = hdrs.Authorization || hdrs.authorization || '';
    const secret = auth.indexOf('Bearer ') === 0 ? auth.slice(7) : '';
    const res = (status, data) => resolve({
      status,
      json: () => Promise.resolve(data),
      arrayBuffer: () => Promise.resolve(data instanceof Uint8Array ? data.buffer.slice(0) : new ArrayBuffer(0))
    });
    if (!__originMag(hdrs.Origin)) { res(403); return; }
    /* zoals readJSON: een json-body die niet parseert (ook tekst na het
       object) is 400; POST /v1/room leest geen body */
    let body = opts.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch (e) { if (!(m === 'POST' && path === '/v1/room')) { res(400); return; } }
    }
    if (m === 'POST' && path === '/v1/link') {
      /* zoals server.go: vol is vol, ook voor een code die er al staat */
      for (const c in __server.links) if (__server.links[c].tot <= __busNu()) delete __server.links[c];
      if (Object.keys(__server.links).length >= MAX_LINKS) { res(429); return; }
      __server.links[body.code] = { payload: body.payload, tot: __busNu() + LINK_TTL };
      res(204);
    }
    else if (m === 'POST' && path === '/v1/bus') {
      /* zelfde regels als bus.go: bus = sha256(bewijs), leeg blob wist, een
         bus houdt het briefje BUS_TTL lang, en vol is vol (een bestaande bus
         mag wel vervangen worden) */
      __sha256hex(body.bewijs).then(function (hex) {
        if (!__busGeldig(body, hex)) { res(400); return; }
        __veegBussen();
        if (body.blob === '') { delete __server.buses[body.bus]; res(204); return; }
        if (!(body.bus in __server.buses) && Object.keys(__server.buses).length >= MAX_BUSES) { res(429); return; }
        __server.buses[body.bus] = { blob: body.blob, tot: __busNu() + BUS_TTL };
        res(204);
      });
    }
    else if (m === 'POST' && path === '/v1/potje') {
      /* zoals handlePotjePost: de regels van een bus, maar dertig dagen na het
         laatste schrijven, een volle tabel weigert een nieuwe bus met 429 en duwt
         er geen weg, dezelfde bytes verlengen alleen, en alleen bus, bewijs,
         blob en als mogen erin staan; als moet de versie zijn van wat er
         staat ('' voor niets), anders verandert er niets en komt er 409 met
         wat er staat; een leeg briefje is 400, want geen schrijven haalt een
         staat weg */
      if (!body || typeof body !== 'object' ||
        Object.keys(body).some(function (k) { return ['bus', 'bewijs', 'blob', 'als'].indexOf(k) < 0; })) { res(400); return; }
      __sha256hex(body.bewijs).then(function (hex) {
        if (!__busGeldig(body, hex) || body.blob == null || body.blob === '' || typeof body.als !== 'string' ||
          !(body.als === '' || /^[a-f0-9]{64}$/.test(body.als))) { res(400); return; }
        __veegPotjes();
        const blob = body.blob, nu = __busNu();
        const oud = __server.potjes[body.bus];
        if (body.als !== (oud ? __versie(oud.blob) : '')) { res(409, { blob: oud ? oud.blob : '' }); return; }
        if (!oud && Object.keys(__server.potjes).length >= MAX_POTJES) { res(429); return; }
        __server.potjes[body.bus] = { blob: blob, tot: nu + POTJE_TTL };
        res(204);
      });
    }
    else if (m === 'POST' && path === '/v1/bus/check') {
      var vraag = body.bussen || [];
      if (vraag.length > MAX_BUS_CHECK) { res(400); return; }
      __veegBussen();
      __veegPotjes();
      var blobs = {}, nuC = __busNu();
      vraag.forEach(function (id) {
        if (!/^[a-f0-9]{64}$/.test(id)) return;
        if (id in __server.buses) blobs[id] = __server.buses[id].blob;
        if (id in __server.potjes) blobs[id] = __server.potjes[id].blob;
      });
      res(200, { blobs: blobs, nu: Math.floor(nuC / 1000) });
    }
    else if (m === 'POST' && path === '/v1/room') {
      const k = __nieuweKamer();
      if (!k) { res(429); return; }
      res(200, { room: k.id, seat: k.host, guest: k.gast });
    }
    else if (m === 'POST' && path === '/v1/pair') {
      /* zelfde validatie als room.go: zelfde-code of rare tekens is 400 */
      if (body.mine === body.theirs || !/^[A-Za-z0-9_-]{8,64}$/.test(body.mine) ||
        !/^[A-Za-z0-9_-]{8,64}$/.test(body.theirs)) { res(400); return; }
      __veegKamers();
      const lo = body.mine < body.theirs ? body.mine : body.theirs;
      const hi = body.mine < body.theirs ? body.theirs : body.mine;
      const key = lo + '|' + hi;
      const p = __server.pending[key];
      if (!p) { __server.pending[key] = { dirA: body.mine }; res(204); }
      else if (p.room) {
        /* idempotent: elke kant haalt zijn eigen stoel op, net als room.go */
        if (body.mine === p.dirA) res(200, { room: p.room, seat: p.seatA, host: true });
        else res(200, { room: p.room, seat: p.seatB, host: false });
      }
      else if (p.dirA === body.mine) res(204);
      else {
        const k = __nieuweKamer();
        if (!k) { res(429); return; }
        p.room = k.id;
        p.seatA = k.host;
        p.seatB = k.gast;
        res(200, { room: k.id, seat: p.seatB, host: false });
      }
    }
    else if (m === 'POST' && path === '/v1/link/redeem') {
      const p = __server.links[body.code];
      delete __server.links[body.code];
      (p === undefined || p.tot <= __busNu()) ? res(404) : res(200, { payload: p.payload });
    } else if (m === 'GET' && path === '/healthz') {
      /* zoals server.go: de server leeft */
      res(200, 'ok\n');
    } else if (m === 'POST' && /^\/v1\/profile\/[^\/]+\/toegang$/.test(path)) {
      /* zoals handleToegang in server.go: wie de sleutel van nu toont, zet er een andere sleutel voor in de plaats */
      const id = path.split('/')[3], prof = __server.profiles[id];
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(id) || secret.length < 16 || secret.length > 128) return res(404);
      if (!body || typeof body !== 'object' || Object.keys(body).some(function (k) { return k !== 'toegang'; })) return res(400);
      const nieuw = typeof body.toegang === 'string' ? body.toegang.trim() : '';
      if (!prof || !(prof.tot > __busNu()) || prof.secret !== secret || nieuw.length < 16 || nieuw.length > 128) return res(404);
      prof.secret = nieuw;
      prof.onbevestigd = false;
      prof.tot = __busNu() + PROFIEL_TTL;
      res(204);
    } else if (path.indexOf('/v1/profile/') === 0) {
      const id = path.slice('/v1/profile/'.length);
      /* zoals profielTTL in server.go: een jaar na het laatste schrijven is het profiel van niemand meer */
      const prof = __server.profiles[id] && __server.profiles[id].tot > __busNu() ? __server.profiles[id] : undefined;
      if (m === 'DELETE') {
        /* zoals handleProfileDelete in server.go: alleen met de sleutel die erstaat; het bestand en zijn plek zijn dan weg */
        if ((__server.wisFout || 0) >= WIS_FOUT_MAX) return res(429);
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(id) || secret.length < 16 || secret.length > 128) return res(404);
        if (!prof || prof.secret !== secret) { __server.wisFout = (__server.wisFout || 0) + 1; return res(404); }
        delete __server.profiles[id];
        res(204);
      } else if (m === 'PUT') {
        /* zoals maxBlob in server.go: een profiel boven 64 KB krijgt 413 */
        if ((body == null ? 0 : body.byteLength != null ? body.byteLength : body.length) > 65536) return res(413);
        if (prof && prof.secret !== secret) return res(404);
        /* een test die de server een antwoord laat geven op elk schrijven: een weigering die niets met dit kind te maken heeft */
        if (__server.profielAntwoord) return res(__server.profielAntwoord);
        /* zoals handleProfilePut: een nieuw profiel is onbevestigd en leeft een dag, een tweede schrijven met het secret
           bevestigt. Een volle tabel maakt plaats met het onbevestigde profiel dat het langst geleden schreef, en pas
           als het nieuwe er staat; zijn er alleen bevestigde, dan weigert hij met hetzelfde 404 als elk ander falen */
        let weg = null;
        if (!prof && !(id in __server.profiles) && Object.keys(__server.profiles).length >= MAX_PROFIELEN) {
          for (const k in __server.profiles) {
            const p = __server.profiles[k];
            if (p.onbevestigd && (weg === null || p.geschreven < __server.profiles[weg].geschreven)) weg = k;
          }
          if (weg === null) return res(404);
        }
        const nieuw = !prof;
        __server.profiles[id] = { secret, blob: new Uint8Array(body), onbevestigd: nieuw, geschreven: (__server.schrijf = (__server.schrijf || 0) + 1),
          tot: __busNu() + (nieuw ? ONBEVESTIGD_TTL : PROFIEL_TTL) };
        if (weg !== null) delete __server.profiles[weg];
        res(204);
      } else {
        (!prof || prof.secret !== secret) ? res(404) : res(200, prof.blob);
      }
    } else if (path.indexOf('/v1/verhuis/') === 0) {
      /* zoals verhuis.go: elke route vraagt de sleutel, en een verkeerde ziet eruit als geen doos; een doos wordt een keer
         geschreven, en van wie hem wissen krijgt alleen de eerste 200. Bij het zetten komt eerst wat de server weet voor hij de
         body leest: de quota van het adres (429), een doos die er al is (409) en een volle tabel (503); dan pas de body,
         te groot (413) of leeg (400). */
      const id = path.slice('/v1/verhuis/'.length);
      if (['GET', 'PUT', 'DELETE'].indexOf(m) < 0) return res(405);
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(id) || secret.length < 16 || secret.length > 128) return res(404);
      __veegDozen();
      const d = __server.dozen[id], nu = __busNu();
      if (m === 'PUT') {
        const v = __server.doosVenster;
        if (v && nu - v.begin < VERHUIS_TTL && v.n >= VERHUIS_PER_DAG) return res(429);
        if (d) return res(409);
        if (Object.keys(__server.dozen).length >= MAX_VERHUIS) return res(503);
        const n = body == null ? 0 : body.byteLength != null ? body.byteLength : body.length;
        if (n > MAX_VERHUIS_BLOB) return res(413);
        if (!n) return res(400);
        __server.dozen[id] = { secret, blob: new Uint8Array(body), tot: nu + VERHUIS_TTL };
        if (!v || nu - v.begin >= VERHUIS_TTL) __server.doosVenster = { begin: nu, n: 1 }; else v.n++;
        res(204);
      } else if (!d || d.secret !== secret) res(404);
      else if (m === 'DELETE') { delete __server.dozen[id]; res(200); }
      else res(200, d.blob);
    } else res(404);
  });
};
var location = maakLocatie();
var history = location.__history;
var innerWidth = 900, innerHeight = 700;
/* scrollen heeft hier geen opmaak; de shim onthoudt alleen wat er gevraagd werd */
var __scrolls = [];
var scrollTo = function (x, y) {
  const top = x && typeof x === 'object' ? x.top : y;
  __scrolls.push({ top: top == null ? null : top });
};
var addEventListener = function () {};
var matchMedia = function () { return { matches: true }; };
/* de looptijd van het apparaat loopt met de klok van de timers en niet met de datum: schuifKlok laat de datum
   springen terwijl de looptijd stilstaat, zoals een telefoon die sliep met de app open */
var performance = { now: () => __klok };
var requestAnimationFrame = function () { return 0; };
var cancelAnimationFrame = function () {};

function __lever(sock, data) {
  const d = typeof __server.vertraging === 'function' ? __server.vertraging(sock, data) : 0;
  const op = Math.max(__klok + d, sock.__laatsteLevering || 0);
  sock.__laatsteLevering = op;
  setTimeout(() => {
    if (sock.readyState === 1 && sock.onmessage) sock.onmessage({ data });
  }, op - __klok);
}
__server.lever = __lever;
/* Nep-WebSocket met dezelfde relay-semantiek als de Go-server: eerste
   bericht is de join {room, seat}, daarna gaan berichten naar het andere
   stoeltje; welkom- en peer-signalen zoals in room.go. Aflevering loopt
   via de timerwachtrij, dus drainTimers() drijft alles aan. */
function WebSocket(url) {
  const self = this;
  this.url = url;
  this.readyState = 0;
  this._room = null;
  this._seat = null;
  /* de kamer zelf, niet het id: zoals room.go gaan berichten tussen twee
     verbonden stoeltjes door, ook als de kamer om zijn leeftijd uit de tabel
     ging */
  this._rm = null;
  this.onopen = null; this.onmessage = null; this.onclose = null;
  /* __origin zet de harnas meteen na het maken; de server weigert een vreemde origin met 403, en de browser meldt dat als
     een fout en 1006 zonder reden */
  this.__origin = '';
  setTimeout(() => {
    if (self.readyState !== 0) return;
    if (!__originMag(self.__origin)) {
      self.readyState = 3;
      if (self.onerror) self.onerror({});
      if (self.onclose) self.onclose({ code: 1006, reason: '', wasClean: false });
      return;
    }
    self.readyState = 1;
    if (self.onopen) self.onopen({});
  }, 0);
  /* __server.vertraging(sock, data) geeft een lijn die tijd kost (in ms); zoals een echte verbinding levert hij in
     volgorde af, ook als een later bericht minder lang onderweg is. Een relay die niet te vertrouwen is:
     __server.relay(data, van, stuur, naar) krijgt elk bericht van een stoeltje; stuur(d) brengt d bij de ander (naar,
     null zolang er niemand is), en wat de haak niet stuurt, komt niet aan. __server.lever(sock, data) stuurt een eigen
     bericht naar een stoeltje. __server.relayLog, een lijst, krijgt elk bericht dat een speler stuurde. */
  const lever = __lever;
  const peer = () => {
    const rm = self._rm;
    if (!rm) return null;
    for (const tok in rm.seats) {
      const so = rm.seats[tok];
      if (tok !== self._seat && so && so.readyState === 1) return so;
    }
    return null;
  };
  this.send = function (data) {
    if (self.readyState !== 1) return;
    /* zoals SetReadLimit(maxWsBytes) in room.go: een bericht boven 4 KiB sluit de lijn van wie het stuurde */
    if (new TextEncoder().encode(String(data)).length > MAX_WS_BYTES) { self._sluit(1009, '', true); return; }
    if (!self._room) {
      let join = null;
      try { join = JSON.parse(data); } catch (e) {}
      if (!join || typeof join !== 'object') { self._sluit(1008, 'eerst joinen', true); return; }
      __veegKamers();
      const rm = __server.wsrooms[join.room];
      /* room.go: een onbekende kamer en een fout token zijn hetzelfde antwoord */
      if (!rm || !(join.seat in rm.seats)) { self._sluit(1008, 'onbekend', true); return; }
      const oud = rm.seats[join.seat];
      self._room = join.room;
      self._rm = rm;
      self._seat = join.seat;
      rm.seats[join.seat] = self;
      rm.joined[join.seat] = true;
      rm.bericht = __busNu();
      /* zoals room.go: eerst zeggen dat het stoeltje is overgenomen, dan de
         lijn dicht zonder sluitbericht, zodat de oude kant weet dat
         herverbinden zinloos is */
      if (oud && oud !== self) {
        setTimeout(function () {
          if (oud.readyState === 1 && oud.onmessage) oud.onmessage({ data: '{"t":"stoel"}' });
          oud._sluit(1006, '', false);
        }, 0);
      }
      /* zoals room.go: het welkom zegt of de ander nu verbonden is */
      const p = peer();
      /* __server.welkomZonderAnder speelt een server die nog niet bijgewerkt is: zijn welkom zegt niets over de ander */
      lever(self, __server.welkomZonderAnder ? '{"t":"welkom"}' : '{"t":"welkom","peer":' + !!p + '}');
      if (p) lever(p, '{"t":"peer","aan":true}');
      return;
    }
    /* zoals room.go: een speler stuurt de berichten van de server zelf niet door */
    if (__serverBericht(data)) return;
    self._rm.bericht = __busNu();
    if (__server.relayLog) __server.relayLog.push({ kamer: self._room, van: self._seat, data: data });
    const stuur = function (d) { const p = peer(); if (p) lever(p, d); };
    if (typeof __server.relay === 'function') __server.relay(data, self, stuur, peer()); else stuur(data);
  };
  /* code en reden zoals de browser ze meldt: 1008 met een reden als de server
     de verbinding weigert (room.go), 1006 als de lijn wegvalt zonder
     sluitbericht (CloseNow in room.go, of het netwerk), 1005 als de app zelf
     sluit */
  this._sluit = function (code, reden, schoon) {
    if (self.readyState === 3) return;
    self.readyState = 3;
    if (self._rm) {
      const rm = self._rm;
      if (rm.seats[self._seat] === self) {
        rm.seats[self._seat] = null;
        rm.touched = __busNu();
        for (const tok in rm.seats) {
          const so = rm.seats[tok];
          if (so && so.readyState === 1) lever(so, '{"t":"peer","aan":false}');
        }
      }
    }
    setTimeout(() => {
      if (!schoon && self.onerror) self.onerror({});
      if (self.onclose) self.onclose({ code, reason: reden, wasClean: schoon });
    }, 0);
  };
  this.close = function () { self._sluit(1005, '', true); };
  /* het netwerk van dit apparaat valt weg */
  this.verbreek = function () { self._sluit(1006, '', false); };
}

/* Een socket zonder netwerk: hij gaat nooit open; de browser meldt een fout
   en sluit met 1006, zonder reden. De server merkt er niets van. */
function GeenNetSocket(url) {
  const self = this;
  this.url = url;
  this.readyState = 0;
  this.onopen = null; this.onmessage = null; this.onclose = null; this.onerror = null;
  this.send = function () {};
  this.close = function () { self.readyState = 3; };
  this.verbreek = function () {};
  setTimeout(function () {
    if (self.readyState === 3) return;
    self.readyState = 3;
    if (self.onerror) self.onerror({});
    if (self.onclose) self.onclose({ code: 1006, reason: '', wasClean: false });
  }, 0);
}

/* Handmatige tijd. Een timer krijgt een moment op een virtuele klok en
   drainTimers loopt standaard vijf seconden vooruit: zo loopt een timer van
   een halve minuut (wachten op een maatje) niet mee in een drain die een
   animatie van 900 ms afhandelt. Geef een groter venster mee om hem wel te
   laten aflopen. */
var __timers = [], __tid = 1, __klok = 0;
var setTimeout = function (fn, ms) { __timers.push({ fn, at: __klok + (ms || 0), id: __tid }); return __tid++; };
var clearTimeout = function (id) { __timers = __timers.filter(t => t.id !== id); };
function drainTimers(max, venster) {
  return drainTot(max, __klok + (venster == null ? 5000 : venster));
}
function drainTot(max, grens) {
  max = max || 400;
  let n = 0;
  while (n < max) {
    __timers.sort((a, b) => a.at - b.at);
    const t = __timers[0];
    if (!t || t.at > grens) break;
    __timers.shift();
    if (t.at > __klok) __klok = t.at;
    n++;
    t.fn();
  }
  return n;
}
function fire(el, type, ev) {
  (el._ev[type] || []).forEach(f => f(Object.assign({ key: '', preventDefault() {} }, ev || {})));
}
