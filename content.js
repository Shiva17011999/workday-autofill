// Workday Autofill — fill engine.
// Finds every field on the current Workday step, works out what it is from Workday's
// element ids / data-automation-id values and, failing that, from the visible label,
// then fills it from the saved profile. Runs in every frame; safe to inject repeatedly.
(() => {
  // When the extension is reloaded or updated (↻ or "Update" in chrome://extensions), the copy of
  // this script already running in an open tab is cut off from the extension. Chrome then reports
  // "Extension context invalidated". A fresh copy injected afterwards shuts the old one down and
  // takes over, instead of leaving the old one to answer clicks.
  const contextAlive = () => { try { return !!(window.chrome && chrome.runtime && chrome.runtime.id); } catch (_) { return false; } };
  const prev = window.__wdAutofill;
  if (prev && typeof prev.alive === 'function' && prev.alive()) return;
  if (prev && typeof prev.shutdown === 'function') { try { prev.shutdown(); } catch (_) {} }
  const STALE_MSG = 'Workday Autofill was updated or reloaded. Refresh this page (F5), then click Autofill again. Your saved answers are kept.';
  const isStaleError = err => /context invalidated|extension context/i.test(String(err && err.message || err));
  let teardown = () => {};

  /* ------------------------------------------------------------------ utils */
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const norm = s => String(s == null ? '' : s).toLowerCase()
    .replace(/[’']/g, '').replace(/[^a-z0-9+]+/g, ' ').trim();
  const textOf = el => (el ? (el.innerText || el.textContent || '') : '').replace(/\s+/g, ' ').trim();
  const isVisible = el => {
    if (!el || !el.isConnected || !el.getClientRects().length) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none';
  };
  // Tiny or positioned off the page: invisible to the user even though the browser "shows" it.
  // Pages can hide fields like this to collect data the user never sees being typed.
  const offPage = el => {
    const r = el.getBoundingClientRect();
    return r.width < 3 || r.height < 3 || r.right + window.scrollX <= 0 || r.bottom + window.scrollY <= 0;
  };
  // Only real Workday pages (https) are filled unless the user explicitly says otherwise.
  // tests/mock-journey.html sets window.__wdaTestAsWorkday to exercise the Workday-only features on
  // localhost. It's honoured on localhost only, and a real page can't set it anyway: in the extension
  // this script runs in its own isolated JavaScript world.
  const ON_WORKDAY = (location.protocol === 'https:' &&
    /(^|\.)(myworkdayjobs|myworkdaysite|myworkday|workday)\.com$/i.test(location.hostname)) ||
    (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && window.__wdaTestAsWorkday === true);
  const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const byIds = ids => String(ids || '').split(/\s+/).map(id => id && document.getElementById(id))
    .filter(Boolean).map(textOf).join(' ');
  const esc = s => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/"/g, '\\"'));

  async function waitFor(fn, timeout = 3000, step = 100) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return fn();
  }

  /* ------------------------------------------------------------------ events */
  function fire(el, type) { el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })); }

  function realClick(el) {
    const o = { bubbles: true, cancelable: true, composed: true };
    try { el.dispatchEvent(new PointerEvent('pointerdown', o)); } catch (_) {}
    el.dispatchEvent(new MouseEvent('mousedown', o));
    try { el.dispatchEvent(new PointerEvent('pointerup', o)); } catch (_) {}
    el.dispatchEvent(new MouseEvent('mouseup', o));
    el.click();
  }

  const KEYCODES = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, Backspace: 8 };
  function pressKey(el, key) {
    const code = KEYCODES[key] || (/^\d$/.test(key) ? 48 + Number(key) : key.toUpperCase().charCodeAt(0));
    for (const type of ['keydown', 'keypress', 'keyup']) {
      if (type === 'keypress' && key.length > 1 && key !== 'Enter') continue;
      const ev = new KeyboardEvent(type, { key, code: /^\d$/.test(key) ? 'Digit' + key : key, bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'keyCode', { get: () => code });
      Object.defineProperty(ev, 'which', { get: () => code });
      el.dispatchEvent(ev);
    }
  }

  function setNativeValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, value); else el.value = value;
  }

  function blurEl(el) {
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('blur'));
    if (document.activeElement === el) el.blur();
  }

  /* ------------------------------------------------------------------ labels */
  function fieldWrapper(el) {
    return el.closest('[data-automation-id^="formField"]') || el.closest('fieldset');
  }

  // Workday dropdowns carry their own placeholder as an accessible name ("Select One Required").
  // That is not the question, so strip it and treat what's left over as no label at all.
  const GENERIC_TAIL = /\s*(\bselect one\b|\bselect\b|\brequired\b|\bsearch\b|\bchoose one\b|\*)\s*$/i;
  function cleanLabel(t) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    let prev;
    do { prev = t; t = t.replace(GENERIC_TAIL, '').trim(); } while (t !== prev);
    return t;
  }

  const CONTROL_SEL = 'input:not([type="hidden"]), textarea, select, button[aria-haspopup="listbox"]';
  // Question text that sits just above the control in the page (labels that aren't wired up
  // with for=/aria-labelledby, rich-text questions, long export-control paragraphs, …).
  function contextLabel(el) {
    let node = el;
    for (let depth = 0; depth < 7 && node && node !== document.body; depth++) {
      for (let sib = node.previousElementSibling; sib; sib = sib.previousElementSibling) {
        const ctrl = sib.matches(CONTROL_SEL) ? sib : sib.querySelector(CONTROL_SEL);
        if (ctrl && isVisible(ctrl)) return '';          // reached the previous field — stop
        const t = cleanLabel(textOf(sib));
        if (t) return t;
      }
      node = node.parentElement;
    }
    return '';
  }

  function labelFor(el) {
    const tries = [
      () => { const l = el.id && document.querySelector(`label[for="${esc(el.id)}"]`); return l ? textOf(l) : ''; },
      () => byIds(el.getAttribute('aria-labelledby')),
      () => { const l = el.closest('label'); return l ? textOf(l) : ''; },
      () => {
        const w = fieldWrapper(el);
        const l = w && w.querySelector('legend, label, [data-automation-id="richText"]');
        return l && !l.contains(el) ? textOf(l) : '';
      },
      () => contextLabel(el),
      () => el.getAttribute('aria-label'),
      () => el.placeholder,
      () => el.title
    ];
    for (const f of tries) {
      const t = cleanLabel(f());
      if (t) return t;
    }
    return '';
  }

  // Question text for a group of radios / checkboxes.
  function groupQuestion(container, options) {
    if (!container) return '';
    const legend = container.querySelector('legend');
    if (legend && textOf(legend)) return textOf(legend);
    if (container.getAttribute('aria-labelledby')) return byIds(container.getAttribute('aria-labelledby'));
    if (container.getAttribute('aria-label')) return container.getAttribute('aria-label');
    const optIds = new Set(options.map(o => o.id).filter(Boolean));
    const lbl = [...container.querySelectorAll('label, [data-automation-id="richText"], [id$="-label"]')]
      .find(l => !optIds.has(l.htmlFor) && !options.some(o => l.contains(o)) && textOf(l));
    if (lbl) return textOf(lbl);
    const w = container.parentElement && fieldWrapper(container.parentElement);
    if (w && w !== container) return groupQuestion(w, options);
    const prev = container.previousElementSibling;
    return prev ? textOf(prev).slice(0, 300) : '';
  }

  function optionLabel(el) {
    let t = '';
    if (el.id) { const l = document.querySelector(`label[for="${esc(el.id)}"]`); if (l) t = textOf(l); }
    if (!t) { const l = el.closest('label'); if (l) t = textOf(l); }
    if (!t && el.getAttribute('aria-labelledby')) t = byIds(el.getAttribute('aria-labelledby'));
    if (!t) t = el.getAttribute('aria-label') || '';
    if (!t && el.nextElementSibling) t = textOf(el.nextElementSibling);
    if (!t && !(el instanceof HTMLInputElement)) t = textOf(el);
    return t;
  }

  function keysOf(el) {
    const w = el.closest('[data-automation-id^="formField-"]');
    return [el.id, el.getAttribute('data-automation-id'), el.getAttribute('name'),
      w && w.getAttribute('data-automation-id')].filter(Boolean);
  }

  const isChecked = el => (el instanceof HTMLInputElement ? el.checked : el.getAttribute('aria-checked') === 'true');

  /* ------------------------------------------------------------------ control discovery */
  const DATE_RE = /dateSection(Month|Day|Year)/i;
  const TEXT_TYPES = new Set(['', 'text', 'email', 'tel', 'number', 'url', 'search']);
  const EXCLUDE = '[data-automation-id="header"], [data-automation-id="utilityButtonBar"], [data-automation-id="footerContainer"], #wda-floating-host';

  function isMultiInput(i) {
    return i.getAttribute('data-uxi-widget-type') === 'selectinput' ||
      i.getAttribute('data-automation-id') === 'searchBox' ||
      i.getAttribute('role') === 'combobox' ||
      !!i.closest('[data-automation-id="multiselectInputContainer"], [data-automation-id="multiSelectContainer"]');
  }
  // Invisible inputs that widgets keep for the form value (1px, transparent, not focusable).
  function isHelperInput(i) {
    const r = i.getBoundingClientRect();
    const s = getComputedStyle(i);
    return (r.width <= 2 || r.height <= 2 || Number(s.opacity) === 0) &&
      (i.tabIndex < 0 || s.pointerEvents === 'none' || Number(s.opacity) === 0);
  }
  const inPopup = el => !!el.closest('[role="listbox"], [data-automation-id="activeListContainer"], [role="dialog"][data-automation-id="popUpDialog"]');

  function collectControls(root) {
    const out = [];
    const seenDate = new Map();

    for (const i of root.querySelectorAll('input')) {
      if (i.closest(EXCLUDE)) continue;
      const da = (i.getAttribute('data-automation-id') || '') + ' ' + i.id;
      const type = (i.getAttribute('type') || '').toLowerCase();

      if (DATE_RE.test(da)) {
        if (!isVisible(i) && !isVisible(i.parentElement)) continue;
        const m = da.match(DATE_RE);
        const gkey = i.id && i.id.includes('-dateSection') ? i.id.split('-dateSection')[0]
          : (i.closest('[data-automation-id="dateInputWrapper"]') || fieldWrapper(i) || i.parentElement.parentElement);
        if (!seenDate.has(gkey)) {
          const wrap = typeof gkey === 'string'
            ? (fieldWrapper(i) || i.closest('[data-automation-id="dateInputWrapper"]') || i.parentElement)
            : gkey;
          let label = '';
          if (typeof gkey === 'string') {
            const l = document.querySelector(`label[for="${esc(gkey)}"]`) || document.getElementById(gkey + '-label');
            if (l) label = textOf(l);
          }
          if (!label) { const fw = fieldWrapper(i); if (fw) { const l = fw.querySelector('legend, label'); if (l) label = textOf(l); } }
          if (!label) label = labelFor(i);
          label = label.replace(/\b(month|day|year)\b/gi, ' ').trim();
          const c = { type: 'date', el: wrap, parts: {}, keys: [typeof gkey === 'string' ? gkey : '', ...keysOf(i)].filter(Boolean), label };
          seenDate.set(gkey, c);
          out.push(c);
        }
        seenDate.get(gkey).parts[m[1].toLowerCase()] = i;
        continue;
      }
      if (type === 'file') {
        // Workday hides its file input behind a drop zone; elsewhere only a visible one is used.
        if (i.disabled || (!ON_WORKDAY && (!isVisible(i) || offPage(i)))) continue;
        out.push({ type: 'file', el: i, keys: keysOf(i), label: labelFor(i) });
        continue;
      }
      if (type === 'radio' || type === 'checkbox') continue; // handled below
      if (!TEXT_TYPES.has(type) || i.disabled || i.readOnly || inPopup(i) || !isVisible(i) || isHelperInput(i) || offPage(i)) continue;
      if (isMultiInput(i)) { out.push({ type: 'multi', el: i, keys: keysOf(i), label: labelFor(i) }); continue; }
      out.push({ type: 'text', el: i, keys: keysOf(i), label: labelFor(i) });
    }

    for (const t of root.querySelectorAll('textarea')) {
      if (t.closest(EXCLUDE) || t.disabled || t.readOnly || !isVisible(t) || offPage(t)) continue;
      out.push({ type: 'text', el: t, keys: keysOf(t), label: labelFor(t) });
    }

    for (const b of root.querySelectorAll('button[aria-haspopup="listbox"], [role="combobox"][aria-haspopup="listbox"]:not(input)')) {
      if (b.closest(EXCLUDE) || b.disabled || inPopup(b) || !isVisible(b) || offPage(b)) continue;
      if (b.closest('[data-automation-id="multiselectInputContainer"], [data-automation-id="multiSelectContainer"]')) continue;
      out.push({ type: 'select', el: b, keys: keysOf(b), label: labelFor(b) });
    }

    for (const s of root.querySelectorAll('select')) {
      if (s.closest(EXCLUDE) || s.disabled || !isVisible(s) || offPage(s)) continue;
      out.push({ type: 'native', el: s, keys: keysOf(s), label: labelFor(s) });
    }

    // Radios and checkboxes, grouped by their question container.
    const groups = new Map();
    for (const el of root.querySelectorAll('input[type="radio"], input[type="checkbox"], [role="radio"], [role="checkbox"]')) {
      if (el.closest(EXCLUDE) || inPopup(el) || el.disabled) continue;
      const isRadio = el.getAttribute('type') === 'radio' || el.getAttribute('role') === 'radio';
      let container = el.closest('fieldset, [role="radiogroup"], [data-automation-id^="formField"]');
      if (!container && isRadio && el.name) {
        const same = [...document.querySelectorAll(`input[type="radio"][name="${esc(el.name)}"]`)];
        container = el.parentElement;
        while (container && !same.every(s => container.contains(s))) container = container.parentElement;
      }
      if (!container) container = el.parentElement && el.parentElement.parentElement;
      if (!container || !isVisible(container) || offPage(container)) continue;
      const k = container;
      if (!groups.has(k)) groups.set(k, { container, els: [], radio: false });
      const g = groups.get(k);
      g.els.push(el);
      g.radio = g.radio || isRadio;
    }
    for (const g of groups.values()) {
      if (g.radio || g.els.length > 1) {
        out.push({ type: 'choice', el: g.container, els: g.els, keys: [...keysOf(g.container), ...keysOf(g.els[0])],
          label: groupQuestion(g.container, g.els) });
      } else {
        const el = g.els[0];
        const own = optionLabel(el);
        const q = groupQuestion(g.container, g.els);
        out.push({ type: 'checkbox', el, keys: keysOf(el), label: own || q, question: q });
      }
    }
    return out;
  }

  /* ------------------------------------------------------------------ value matching */
  const STATES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico' };
  const SYNONYMS = [
    ['united states of america', 'united states', 'usa', 'us', 'u s a', 'america'],
    ['united kingdom', 'uk', 'great britain', 'england'],
    ['united arab emirates', 'uae'],
    ['mobile', 'cell', 'cellular', 'mobile phone'],
    ['decline to self identify', 'i do not wish to answer', 'i do not want to answer', 'prefer not to say', 'decline to answer']
  ];

  function candidates(value, opts) {
    opts = opts || {};
    if (value == null) return [];
    const raw = Array.isArray(value) ? value : String(value).split('|');
    const out = [];
    for (let v of raw) {
      v = String(v).trim();
      if (!v) continue;
      out.push(v);
      const n = norm(v);
      if (opts.state) {
        if (STATES[v.toUpperCase()]) out.push(STATES[v.toUpperCase()]);
        const ab = Object.keys(STATES).find(k => norm(STATES[k]) === n);
        if (ab) out.push(ab);
      }
      for (const g of SYNONYMS) if (g.includes(n)) out.push(...g.filter(x => x !== n));
      if (n === 'yes') out.push('true');
      if (n === 'no') out.push('false');
    }
    return [...new Set(out)];
  }

  const tokEq = (a, b) => a === b ||
    (Math.min(a.length, b.length) >= 4 && Math.abs(a.length - b.length) <= 2 && (a.startsWith(b) || b.startsWith(a)));

  function scoreText(option, desired) {
    const o = norm(option), d = norm(desired);
    if (!o || !d) return 0;
    if (o === d) return 100;
    const ot = o.split(' '), dt = d.split(' ');
    if (dt.length <= ot.length && dt.every((t, i) => tokEq(ot[i], t))) return 90 - Math.min(10, ot.length - dt.length);
    if (ot.length < dt.length && ot.every((t, i) => tokEq(dt[i], t))) return 72;
    if ((' ' + o + ' ').includes(' ' + d + ' ')) return 68;
    if (dt.length > 1) {
      const hit = dt.filter(t => ot.some(x => tokEq(x, t))).length / dt.length;
      if (hit >= 0.75) return 50;
    }
    return 0;
  }

  // Pick the best option for the first candidate that clearly matches; fall back to a weaker overall match.
  function bestOption(options, cands) {
    const score = (o, c) => Math.max(scoreText(o.text, c), o.alt ? scoreText(o.alt, c) * 0.95 : 0);
    for (const c of cands) {
      let best = null, bs = 0;
      for (const o of options) { const s = score(o, c); if (s > bs) { bs = s; best = o; } }
      if (bs >= 68) return best;
    }
    let best = null, bs = 0;
    for (const c of cands) for (const o of options) { const s = score(o, c); if (s > bs) { bs = s; best = o; } }
    return bs >= 50 ? best : null;
  }
  const bestScore = (text, cands) => Math.max(0, ...cands.map(c => scoreText(text, c)));

  const truthy = v => {
    if (typeof v === 'boolean') return v;
    const n = norm(v);
    if (/^(yes|true|y|check|checked|on|1|agree|i agree)$/.test(n)) return true;
    if (/^(no|false|n|uncheck|unchecked|off|0)$/.test(n)) return false;
    return null;
  };

  /* ------------------------------------------------------------------ fillers */
  let profile, settings, resume, report, handled;

  async function fillText(el, value) {
    value = String(value);
    if (el.value && !settings.overwrite) return norm(el.value) === norm(value) ? 'same' : 'skipped';
    if (el.value === value) return 'same';
    el.focus();
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    setNativeValue(el, value);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' }));
    fire(el, 'change');
    await sleep(30);
    blurEl(el);
    return 'filled';
  }

  function visibleListboxes() {
    return [...document.querySelectorAll('[role="listbox"], [data-automation-id="activeListContainer"]')]
      .filter(l => isVisible(l) && !l.closest('[data-automation-id="selectedItemList"]') &&
        l.getAttribute('data-automation-id') !== 'selectedItemList');
  }

  function findOpenList(trigger, before) {
    const id = trigger && (trigger.getAttribute('aria-controls') || trigger.getAttribute('aria-owns'));
    if (id) {
      const e = document.getElementById(id);
      if (e && isVisible(e)) return e;
    }
    const lists = visibleListboxes().filter(l => listOptions(l).length);
    const fresh = lists.filter(l => !before || !before.includes(l));
    return fresh[fresh.length - 1] || lists[lists.length - 1] || null;
  }

  function listOptions(list) {
    let opts = [...list.querySelectorAll('[role="option"]')];
    if (!opts.length) opts = [...list.querySelectorAll('[data-automation-id="promptOption"], [data-automation-id="menuItem"]')];
    return opts.filter(o => !o.closest('[data-automation-id="selectedItemList"]') && textOf(o))
      .map(o => ({ el: o, text: o.getAttribute('data-automation-label') || textOf(o) }));
  }

  function scroller(list) {
    let e = list;
    for (let i = 0; i < 4 && e; i++, e = e.parentElement) if (e.scrollHeight > e.clientHeight + 4) return e;
    return null;
  }

  function closeList(trigger) {
    const t = document.activeElement || trigger;
    pressKey(t, 'Escape');
    if (trigger) pressKey(trigger, 'Escape');
  }

  const PLACEHOLDER = /^(select one|select|choose one|choose|please select|none selected|)$/;

  async function selectDropdown(btn, value, opts) {
    const cands = candidates(value, opts);
    if (!cands.length) return 'nomatch';
    const cur = norm(textOf(btn));
    if (!PLACEHOLDER.test(cur)) {
      if (bestScore(cur, cands) >= 68) return 'same';
      if (!settings.overwrite) return 'skipped';
    }
    const before = visibleListboxes();
    realClick(btn);
    const list = await waitFor(() => findOpenList(btn, before), 3000);
    if (!list) return 'failed';
    await sleep(150);
    let opt = bestOption(listOptions(list), cands);
    const sc = scroller(list);
    for (let i = 0; !opt && sc && i < 40 && sc.scrollTop + sc.clientHeight < sc.scrollHeight - 2; i++) {
      sc.scrollTop += Math.max(60, sc.clientHeight - 40);
      await sleep(120);
      opt = bestOption(listOptions(list), cands);
    }
    if (!opt) { closeList(btn); await sleep(150); return 'nomatch'; }
    opt.el.scrollIntoView({ block: 'nearest' });
    realClick(opt.el);
    await sleep(350);
    if (isVisible(list) && PLACEHOLDER.test(norm(textOf(btn)))) {
      const inner = opt.el.querySelector('div, span');
      if (inner) { realClick(inner); await sleep(300); }
    }
    if (isVisible(list) && list.isConnected) closeList(btn);
    return 'filled';
  }

  function selectedPills(wrap) {
    if (!wrap) return [];
    return [...wrap.querySelectorAll('[data-automation-id="selectedItem"], [data-automation-id="selectedItemList"] [role="option"], [data-automation-id="selectedItemList"] li')]
      .map(e => e.getAttribute('title') || textOf(e)).filter(Boolean);
  }

  async function multiPickOne(input, wrap, cands) {
    const startCount = selectedPills(wrap).length;
    const terms = cands.filter((c, i) => i < 4);
    for (const term of terms) {
      const before = visibleListboxes();
      input.focus();
      realClick(input);
      setNativeValue(input, term);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, data: term, inputType: 'insertText' }));
      await sleep(200);
      pressKey(input, 'Enter');
      for (let depth = 0; depth < 4; depth++) {
        const list = await waitFor(() => findOpenList(input, depth ? null : before), 3500);
        if (!list) break;
        await sleep(450); // let search results arrive
        const opt = bestOption(listOptions(list), cands);
        if (!opt) break;
        const targetEl = opt.el.querySelector('input[type="checkbox"]') || opt.el;
        realClick(targetEl);
        const done = await waitFor(() => selectedPills(wrap).length > startCount, 1200);
        if (done) { closeList(input); blurEl(input); await sleep(200); return true; }
        // A category was opened instead of a leaf — look again one level deeper.
      }
      closeList(input);
      setNativeValue(input, '');
      fire(input, 'input');
      await sleep(200);
    }
    blurEl(input);
    return false;
  }

  async function selectMulti(input, value, opts) {
    const wrap = input.closest('[data-automation-id^="formField"]') ||
      (input.closest('[data-automation-id="multiSelectContainer"], [data-automation-id="multiselectInputContainer"]') || input).parentElement;
    const values = Array.isArray(value) ? value : [value];
    const existing = selectedPills(wrap);
    if (existing.length && !Array.isArray(value)) {
      return bestScore(existing.join(' '), candidates(value, opts)) >= 50 ? 'same' : 'skipped';
    }
    let filled = 0, failed = 0;
    for (const v of values) {
      const cands = candidates(v, opts);
      if (!cands.length) continue;
      if (selectedPills(wrap).some(t => bestScore(t, cands) >= 68)) continue;
      if (await multiPickOne(input, wrap, cands)) filled++; else failed++;
    }
    if (filled) return 'filled';
    return failed ? 'nomatch' : 'same';
  }

  async function selectNative(sel, value, opts) {
    const cands = candidates(value, opts);
    const options = [...sel.options].filter(o => o.value !== '' || o.text.trim())
      .map(o => ({ el: o, text: o.text, alt: o.value }));
    const cur = sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex] : null;
    if (cur && cur.value && !PLACEHOLDER.test(norm(cur.text))) {
      if (bestScore(cur.text, cands) >= 68) return 'same';
      if (!settings.overwrite) return 'skipped';
    }
    const opt = bestOption(options, cands);
    if (!opt) return 'nomatch';
    sel.value = opt.el.value;
    fire(sel, 'input'); fire(sel, 'change');
    return 'filled';
  }

  async function pickChoice(c, value) {
    const cands = candidates(value);
    const options = c.els.map(e => ({ el: e, text: optionLabel(e), alt: e.value && !/^on$/i.test(e.value) ? e.value : '' }));
    const checked = options.filter(o => isChecked(o.el));
    const opt = bestOption(options, cands);
    if (checked.length) {
      if (opt && isChecked(opt.el)) return 'same';
      if (!settings.overwrite) return 'skipped';
    }
    if (!opt) return 'nomatch';
    if (!isChecked(opt.el)) {
      opt.el.click();
      await sleep(200);
      if (!isChecked(opt.el)) {
        const lbl = opt.el.id && document.querySelector(`label[for="${esc(opt.el.id)}"]`);
        if (lbl) { realClick(lbl); await sleep(200); }
      }
    }
    return 'filled';
  }

  async function setCheckbox(el, value) {
    const want = truthy(value);
    if (want === null) return 'nomatch';
    if (!want && !isChecked(el)) return 'noop';
    if (isChecked(el) === want) return 'same';
    if (!want && !settings.overwrite) return 'skipped';
    el.click();
    await sleep(250);
    return 'filled';
  }

  /* Workday dates are three small inputs (MM / DD / YYYY), each with a "display" element drawn on
     top of it. Workday sends typed digits to the part whose display was clicked last, and moves
     on to the next part by itself when one is full. So: click the display that belongs to this
     exact part (never just the first one in the box, which is always the month), then check what
     Workday actually stored. */
  function segmentDisplay(inp) {
    const sels = [];
    const da = inp.getAttribute('data-automation-id') || '';
    if (/-input$/.test(da)) sels.push(`[data-automation-id="${esc(da.replace(/-input$/, '-display'))}"]`);
    if (inp.id && /-input$/.test(inp.id)) sels.push('#' + esc(inp.id.replace(/-input$/, '-display')));
    const scope = inp.closest('[data-automation-id="dateInputWrapper"]') || (inp.parentElement && inp.parentElement.parentElement) || document;
    for (const sel of sels) {
      const d = scope.querySelector(sel);
      if (d) return d;
    }
    // A neighbouring display only counts when this part has its own container.
    const p = inp.parentElement;
    return p && p.querySelectorAll('input').length === 1 ? p.querySelector('[data-automation-id$="-display"]') : null;
  }

  function segmentValue(inp) {
    const now = inp.getAttribute('aria-valuenow');
    if (now != null && now !== '' && !isNaN(Number(now))) return Number(now);
    const n = parseInt(inp.value, 10);
    if (!isNaN(n)) return n;
    const d = segmentDisplay(inp);
    const m = d && textOf(d).match(/\d+/);
    return m ? Number(m[0]) : null;
  }

  function focusSegment(inp) {
    const display = segmentDisplay(inp);
    if (display) realClick(display); else realClick(inp);
    inp.focus();
  }

  // Types digits the way a keyboard would: a key press, and the character itself if the page
  // didn't handle the key.
  async function typeDigits(inp, digits) {
    for (const ch of digits) {
      const target = document.activeElement && document.activeElement.tagName === 'INPUT' ? document.activeElement : inp;
      const before = target.value;
      pressKey(target, ch);
      if (target.value === before && document.activeElement === target && target.getAttribute('aria-valuenow') == null) {
        setNativeValue(target, before + ch);
        target.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }));
      }
      await sleep(40);
    }
  }

  async function typeSegment(inp, val) {
    focusSegment(inp);
    setNativeValue(inp, val);
    inp.dispatchEvent(new InputEvent('input', { bubbles: true, data: val, inputType: 'insertText' }));
    fire(inp, 'change');
    await sleep(60);
    if (segmentValue(inp) !== Number(val)) {
      // A spin-button part that only listens to key presses: clear it, then type into this part.
      focusSegment(inp);
      for (let i = 0; i < 4; i++) pressKey(document.activeElement || inp, 'Backspace');
      setNativeValue(inp, '');
      await typeDigits(inp, val);
    }
    await sleep(60);
  }

  const DATE_ORDER = ['month', 'day', 'year'];
  const partText = (k, d) => (k === 'year' ? String(d.year) : String(d[k]).padStart(2, '0'));
  function dateMatches(parts, d) {
    return DATE_ORDER.every(k => !parts[k] || !d[k] || segmentValue(parts[k]) === Number(d[k]));
  }

  // opts.always: set this date even if the box already has one (the self-identification date
  // must always be today's).
  async function fillDate(c, d, opts) {
    opts = opts || {};
    if (!d) return 'nomatch';
    const parts = c.parts;
    const has = DATE_ORDER.filter(k => parts[k] && d[k]);
    if (!has.length) return 'nomatch';
    const filled = Object.values(parts).some(i => i && segmentValue(i) != null);
    if (filled && dateMatches(parts, d)) return 'same';
    if (filled && !settings.overwrite && !opts.always) return 'skipped';

    for (const k of has) await typeSegment(parts[k], partText(k, d));
    if (dateMatches(parts, d)) { blurEl(document.activeElement || parts[has[0]]); return 'filled'; }

    // Second way: type the whole date from the first part, as a person would (MMDDYYYY);
    // Workday moves from part to part by itself.
    const first = parts[has[0]];
    focusSegment(first);
    for (const k of has) { for (let i = 0; i < 4; i++) pressKey(parts[k], 'Backspace'); }
    focusSegment(first);
    await typeDigits(first, has.map(k => partText(k, d)).join(''));
    await sleep(100);
    blurEl(document.activeElement || first);
    return dateMatches(parts, d) ? 'filled' : 'failed';
  }

  function b64ToBytes(dataUrl) {
    const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  let uploadedThisRun = false;
  async function uploadResume(input) {
    if (!resume || !resume.dataUrl) return 'noop';   // no resume saved: nothing to report
    if (uploadedThisRun) return 'skipped';
    if (input.files && input.files.length) return 'same';
    if (resume.name && document.body && document.body.innerText.includes(resume.name)) return 'same';
    const file = new File([b64ToBytes(resume.dataUrl)], resume.name || 'resume.pdf', { type: resume.type || 'application/pdf' });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    fire(input, 'input');
    fire(input, 'change');
    uploadedThisRun = true;
    await sleep(1500);
    return 'filled';
  }

  async function applyValue(c, value, opts = {}) {
    switch (c.type) {
      case 'text': return fillText(c.el, Array.isArray(value) ? value.join(', ') : value);
      case 'select': return selectDropdown(c.el, value, opts);
      case 'multi': return selectMulti(c.el, value, opts);
      case 'native': return selectNative(c.el, value, opts);
      case 'choice': return pickChoice(c, Array.isArray(value) ? value[0] : value);
      case 'checkbox': return setCheckbox(c.el, value);
      case 'date': return fillDate(c, value, opts);
      case 'file': return uploadResume(c.el);
    }
    return 'nomatch';
  }

  /* ------------------------------------------------------------------ profile helpers */
  function ym(v) {
    if (!v) return null;
    const s = String(v).trim();
    let m = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/);
    if (m) return { year: m[1], month: m[2], day: m[3] || '' };
    m = s.match(/^(\d{1,2})\/(\d{4})$/);
    if (m) return { year: m[2], month: m[1], day: '' };
    m = s.match(/^(\d{4})$/);
    if (m) return { year: m[1], month: '', day: '' };
    return null;
  }
  function today() {
    const d = new Date();
    return { year: String(d.getFullYear()), month: String(d.getMonth() + 1), day: String(d.getDate()) };
  }
  const fullName = p => [p.personal.firstName, p.personal.lastName].filter(Boolean).join(' ');
  const skillsList = p => String(p.skills || '').split(/[,\n]/).map(s => s.trim()).filter(Boolean);

  /* ------------------------------------------------------------------ field rules
     k = matched against element id / data-automation-id / name (most reliable)
     l = matched against the normalised visible label
     t = which control kinds the rule may fill: text | pick | value | checkbox | date | file */
  const GLOBAL_RULES = [
    { name: 'Country', k: /^country--country$|countryDropdown|^country$/i, l: /^country( territory| region)?$/, t: 'pick', v: p => p.address.country },
    { name: 'First name', k: /legalName--firstName|legalNameSection_firstName|^firstName$/i, l: /^(legal )?first name|^given name/, t: 'text', v: p => p.personal.firstName },
    { name: 'Middle name', k: /legalName--middleName|legalNameSection_middleName|^middleName$/i, l: /^(legal )?middle name/, t: 'text', v: p => p.personal.middleName },
    { name: 'Last name', k: /legalName--lastName|legalNameSection_lastName|^lastName$|familyName/i, l: /^(legal )?last name|^family name|^surname/, t: 'text', v: p => p.personal.lastName },
    { name: 'Email', k: /email/i, l: /\be ?mail\b/, t: 'text', v: p => p.personal.email },
    { name: 'Phone device type', k: /phoneType|phone-device-type|deviceType/i, l: /phone (device )?type/, t: 'pick', v: p => p.personal.phoneType },
    { name: 'Phone country code', k: /countryPhoneCode|country-phone-code/i, l: /country phone code|phone country|^country code/, t: 'pick', v: p => p.personal.phoneCountry },
    { name: 'Phone extension', k: /phoneNumber--extension|phone-extension|^extension$/i, l: /^(phone )?extension|^ext\b/, t: 'text', v: p => p.personal.phoneExtension },
    { name: 'Phone number', k: /phoneNumber--phoneNumber|^phone-number$|^phoneNumber$|^phone$/i, l: /^(phone|mobile|telephone|cell)( number)?$/, t: 'text', v: p => p.personal.phoneNumber },
    { name: 'Address line 1', k: /addressLine1/i, l: /^address line 1|^street|^address$/, t: 'text', v: p => p.address.line1 },
    { name: 'Address line 2', k: /addressLine2/i, l: /^address line 2|^apartment|^suite/, t: 'text', v: p => p.address.line2 },
    { name: 'City', k: /--city$|_city$|^city$/i, l: /^city|^town/, t: 'value', v: p => p.address.city },
    { name: 'State', k: /countryRegion|--region$|_region$|^state$/i, l: /^state|^province|^region/, t: 'value', v: p => p.address.state, opts: { state: true } },
    { name: 'Postal code', k: /postalCode|zip/i, l: /postal|zip/, t: 'text', v: p => p.address.postalCode },
    { name: 'County', k: /--county$|regionSubdivision1|^county$/i, l: /^county/, t: 'value', v: p => p.address.county },
    { name: 'How did you hear', k: /source--source|^source$|sourcePrompt|sourceDropdown|howDidYouHear/i, l: /how did you (hear|learn|find)|referral source|^source$/, t: 'pick', v: p => p.application.source },
    { name: 'Previously worked here', k: /previousWorker|candidateIsPreviousWorker/i, l: /previous(ly)? (worked|employed|worker)|former (employee|worker)|(worked|employed) (for|at|by) .{0,80}(before|previously|in the past)|ever (been )?(employed|worked)/, t: 'pick', v: p => p.application.previousWorker },
    { name: 'LinkedIn', k: /linkedin/i, l: /linkedin/, t: 'text', v: p => p.links.linkedin },
    { name: 'GitHub', k: /github/i, l: /github/, t: 'text', v: p => p.links.github },
    { name: 'Portfolio / website', k: /portfolio|personalWebsite/i, l: /portfolio|personal (web ?site|url)/, t: 'text', v: p => p.links.portfolio },
    { name: 'Skills', k: /skills/i, l: /^skills?$/, t: 'pick', v: p => skillsList(p) },
    { name: 'Resume', k: /resume|cv|attachment|file-upload/i, l: /resume|\bcv\b|attach|upload/, t: 'file', v: () => true },
    { name: 'Hispanic or Latino', k: /hispanic/i, l: /hispanic|latin[oa]/, t: 'pick', v: p => p.eeo.hispanic },
    { name: 'Gender', k: /gender/i, l: /gender|^sex$/, t: 'pick', v: p => p.eeo.gender },
    { name: 'Race / ethnicity', k: /ethnicity|race/i, l: /ethnic|\brace\b/, t: 'pick', v: p => p.eeo.ethnicity },
    { name: 'Veteran status', k: /veteran/i, l: /veteran/, t: 'pick', v: p => p.eeo.veteran },
    { name: 'Disability', k: /disability/i, l: /disabilit/, t: 'pick', v: p => p.eeo.disability },
    { name: 'Self-ID name', k: /selfIdentifiedDisabilityData--name|disability.*--name$/i, l: /^(your )?(full )?name$/, t: 'text', v: p => fullName(p) },
    { name: 'Self-ID date', k: /dateSignedOn|selfIdentified.*date/i, l: /^date$|^today|signature date/, t: 'date', v: () => today(), opts: { always: true } },
    { name: 'Terms & consent', k: /termsAndConditions|acceptTerms|agreementCheckbox/i, l: /i (have read|agree|consent|understand|acknowledge|certify|accept)|terms (and|&) conditions/, t: 'checkbox', v: p => (p.settings.acceptTerms ? true : null) },
    { name: 'Salary expectation', k: /salary|compensation/i, l: /salary|compensation|desired pay|pay expectation/, t: 'value', v: p => p.application.salary },
    { name: 'Available start date', k: /availableStartDate|startDateAvailable/i, l: /available (to )?start|earliest start|when can you start/, t: 'value', v: p => p.application.startDate }
  ];

  const PANEL_DEFS = [
    {
      kind: 'work', idPrefix: /^(workExperience-\d+)--/i, daPrefix: /^workExperience-\d+$/i,
      heading: /^work experience/, items: p => p.work || [],
      rules: [
        { k: /jobTitle/i, l: /job title|^position|^title/, t: 'value', v: e => e.title },
        { k: /companyName|^company$/i, l: /^company|employer|organi[sz]ation/, t: 'value', v: e => e.company },
        { k: /--location$|^location$/i, l: /^location/, t: 'value', v: e => e.location },
        { k: /currentlyWorkHere/i, l: /currently work here|current(ly)? (employed|role|job|position)/, t: 'checkbox', v: e => !!e.current },
        { k: /startDate/i, l: /^from|^start/, t: 'date', v: e => ym(e.start) },
        { k: /endDate/i, l: /^to\b|^end/, t: 'date', v: e => (e.current ? null : ym(e.end)) },
        { k: /roleDescription|description/i, l: /description|responsibilit|summary/, t: 'text', v: e => e.description }
      ]
    },
    {
      kind: 'education', idPrefix: /^(education-\d+)--/i, daPrefix: /^education-\d+$/i,
      heading: /^education/, items: p => p.education || [],
      rules: [
        { k: /schoolName|^school$|university/i, l: /school|university|college|institution/, t: 'value', v: e => e.school },
        { k: /degree/i, l: /^degree|qualification/, t: 'value', v: e => e.degree },
        { k: /fieldOfStudy|major/i, l: /field of study|major|discipline/, t: 'value', v: e => e.field },
        { k: /gradeAverage|gpa/i, l: /gpa|grade average|overall result/, t: 'value', v: e => e.gpa },
        { k: /firstYearAttended|startDate/i, l: /^from|^start|first year/, t: 'date', v: e => ym(e.start) },
        { k: /lastYearAttended|endDate/i, l: /^to\b|^end|last year|graduat/, t: 'date', v: e => ym(e.end) }
      ]
    },
    {
      kind: 'language', idPrefix: /^(language-\d+)--/i, daPrefix: /^language-\d+$/i,
      heading: /^languages?/, items: p => (p.languages || []).filter(l => l && l.language),
      rules: [
        { k: /--language$|^language$/i, l: /^language$/, t: 'pick', v: e => e.language },
        { k: /native/i, l: /native|fluent/, t: 'checkbox', v: e => !!e.native },
        { k: /proficiency/i, l: /reading|writing|speaking|listening|comprehension|overall|proficien/, t: 'pick', v: e => e.proficiency, all: true }
      ]
    },
    {
      kind: 'website', idPrefix: /^(webAddress-\d+)--/i, daPrefix: /^webAddress-\d+$/i,
      heading: /^websites?/, items: (p, hasLinkedInField) =>
        [hasLinkedInField ? '' : p.links.linkedin, p.links.github, p.links.portfolio, p.links.other]
          .filter(Boolean).map(url => ({ url })),
      rules: [{ k: /url|website/i, l: /url|website|web address/, t: 'text', v: e => e.url }]
    }
  ];

  const TYPE_OK = {
    text: c => c.type === 'text',
    pick: c => ['select', 'multi', 'native', 'choice'].includes(c.type),
    value: c => ['text', 'select', 'multi', 'native', 'choice'].includes(c.type),
    checkbox: c => c.type === 'checkbox',
    date: c => c.type === 'date',
    file: c => c.type === 'file'
  };

  /* ------------------------------------------------------------------ repeating sections */
  function commonAncestor(els) {
    let p = els[0].parentElement;
    while (p && !els.every(e => p.contains(e))) p = p.parentElement;
    return p || document.body;
  }

  function getPanels(def) {
    const groups = new Map();
    for (const el of document.querySelectorAll('[id]')) {
      const m = el.id.match(def.idPrefix);
      if (m && !el.closest(EXCLUDE)) {
        if (!groups.has(m[1])) groups.set(m[1], []);
        groups.get(m[1]).push(el);
      }
    }
    if (groups.size) return [...groups.values()].map(commonAncestor);

    const byDa = [...document.querySelectorAll('[data-automation-id]')]
      .filter(e => def.daPrefix.test(e.getAttribute('data-automation-id')));
    if (byDa.length) return byDa;

    const numbered = new RegExp(def.heading.source + '\\s*\\d+$');
    const heads = [...document.querySelectorAll('h2, h3, h4, h5, [role="heading"]')]
      .filter(h => numbered.test(norm(textOf(h))));
    return heads.map(h => {
      let p = h.parentElement;
      while (p && p.parentElement && !p.querySelector('input, textarea, button[aria-haspopup]')) p = p.parentElement;
      const grp = h.closest('[role="group"]');
      return grp && grp.querySelector('input, textarea, button[aria-haspopup]') ? grp : p;
    });
  }

  function sectionHeadingFor(el) {
    let p = el.parentElement;
    for (let hops = 0; p && hops < 8; hops++, p = p.parentElement) {
      const lb = p.getAttribute('aria-labelledby');
      let t = lb ? norm(byIds(lb)) : '';
      if (!t) { const h = p.querySelector('h2, h3, h4, h5, [role="heading"]'); if (h) t = norm(textOf(h)); }
      if (t) return t;
    }
    return '';
  }

  function findAddButton(def) {
    const btns = [...document.querySelectorAll('button, [role="button"]')].filter(b => isVisible(b) && !b.closest(EXCLUDE));
    for (const b of btns) {
      const t = norm(textOf(b) || b.getAttribute('aria-label'));
      const da = b.getAttribute('data-automation-id') || '';
      if (!/^add( another)?\b/.test(t) && !/^add-button$|^add$/i.test(da)) continue;
      const aria = norm(b.getAttribute('aria-label') || '').replace(/^add (another )?/, '');
      if (aria && def.heading.test(aria)) return b;
      if (def.heading.test(sectionHeadingFor(b))) return b;
    }
    return null;
  }

  async function fillPanel(def, root, entry) {
    const used = new Set();
    for (const rule of def.rules) {
      const val = rule.v(entry);
      if (val == null || val === '') continue;
      const ctrls = collectControls(root).filter(c => TYPE_OK[rule.t](c) && !used.has(c.el));
      let hits = ctrls.filter(c => c.keys.some(k => rule.k.test(k)));
      if (!hits.length) hits = ctrls.filter(c => rule.l.test(norm(c.label)));
      for (const c of rule.all ? hits : hits.slice(0, 1)) {
        used.add(c.el);
        handled.add(c.el);
        const res = await applyValue(c, val);
        record(res, `${def.kind} – ${c.label || rule.k.source}`, c);
      }
    }
  }

  async function fillPanels(hasLinkedInField) {
    for (const def of PANEL_DEFS) {
      const items = def.items(profile, hasLinkedInField);
      if (!items.length) continue;
      for (let i = 0; i < items.length; i++) {
        let panels = getPanels(def);
        if (panels.length <= i) {
          if (!settings.autoAdd) break;
          const btn = findAddButton(def);
          if (!btn) break;
          const count = panels.length;
          realClick(btn);
          await waitFor(() => getPanels(def).length > count, 3000);
          await sleep(400);
          panels = getPanels(def);
          if (panels.length <= i) break;
        }
        await fillPanel(def, panels[i], items[i]);
      }
    }
  }

  /* ------------------------------------------------------------------ global fields + Q&A */
  function qaRegex(match) {
    // Long patterns (e.g. from an imported file) are treated as plain text, which can't hang the page.
    try { if (String(match).length > 300) throw new Error('too long'); return new RegExp(match, 'i'); } catch (_) {
      return new RegExp(String(match).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    }
  }

  // Split "a|b (c|d)" on the top-level "|" only → ["a", "b (c|d)"]. Splitting inside a regex
  // group would turn fragments like "us" or "at" into words that match almost any question.
  function topLevelAlternatives(s) {
    const out = [];
    let depth = 0, cur = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '\\') { cur += ch + (s[i + 1] || ''); i++; continue; }
      if (ch === '(' || ch === '[') depth++;
      else if ((ch === ')' || ch === ']') && depth > 0) depth--;
      if (ch === '|' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out;
  }

  function matchQA(label) {
    const n = norm(label);
    if (!n) return null;
    const padded = ' ' + n + ' ';
    for (const r of profile.qa || []) {
      if (!r || !r.match || r.answer == null || r.answer === '') continue;
      // Plain text (a pasted question, punctuation and all) matches ignoring punctuation/case;
      // each top-level "|" alternative is tried the same way. Otherwise it's treated as a pattern.
      const plain = topLevelAlternatives(String(r.match)).map(norm).filter(p => p.length >= 3);
      if (plain.some(p => padded.includes(' ' + p + ' '))) return r;
      if (qaRegex(r.match).test(n) || qaRegex(r.match).test(label)) return r;
    }
    return null;
  }

  // Field-id matches are certain; label matches are a guess. Returns { rule, byKey }.
  function ruleMatch(c) {
    const byKey = GLOBAL_RULES.find(r => TYPE_OK[r.t](c) && c.keys.some(k => r.k.test(k)));
    if (byKey) return { rule: byKey, byKey: true };
    const label = norm(c.label);
    let r = label ? GLOBAL_RULES.find(r => TYPE_OK[r.t](c) && r.l.test(label)) : null;
    if (!r && c.type === 'choice') {
      // Generic question ("Please check one of the boxes below") — the options themselves say what it is.
      const opts = norm(c.els.map(optionLabel).join(' '));
      r = GLOBAL_RULES.find(x => ['Disability', 'Veteran status', 'Gender', 'Race / ethnicity', 'Hispanic or Latino'].includes(x.name) && x.l.test(opts));
    }
    return { rule: r || null, byKey: false };
  }
  const ruleFor = c => ruleMatch(c).rule;

  async function fillGlobal() {
    const fileCtrls = [];
    for (let pass = 0; pass < 3; pass++) {
      const panelRoots = PANEL_DEFS.flatMap(getPanels);
      let ctrls = collectControls(document)
        .filter(c => !handled.has(c.el) && !panelRoots.some(r => r.contains(c.el)));
      if (!ctrls.length) break;
      // Country first: Workday re-renders the address block when it changes.
      ctrls.sort((a, b) => (ruleFor(b) && ruleFor(b).name === 'Country') - (ruleFor(a) && ruleFor(a).name === 'Country'));
      let changedCountry = false;
      for (const c of ctrls) {
        if (!c.el.isConnected) continue;
        handled.add(c.el);
        if (c.type === 'file') { fileCtrls.push(c); continue; }
        // Order: field-id rule → your question rules → label-guess rule.
        const { rule: found, byKey } = ruleMatch(c);
        const valueOf = r => {
          const v = r ? r.v(profile, c) : null;
          return v == null || v === '' || (Array.isArray(v) && !v.length) ? null : v;
        };
        let rule = byKey ? found : null;
        let value = valueOf(rule);
        let name = rule ? rule.name : '';
        if (value == null) {
          const qa = (c.type !== 'date' && c.type !== 'file') ? matchQA(c.label) : null;
          if (qa) { rule = null; value = qa.answer; name = 'Question: ' + c.label.replace(/\s*\*\s*$/, '').slice(0, 70); }
        }
        if (value == null && !byKey && found) { rule = found; value = valueOf(found); name = found.name; }
        if (value == null) continue;
        const res = await applyValue(c, value, (rule && rule.opts) || {});
        record(res, name, c);
        if (rule && rule.name === 'Country' && res === 'filled') { changedCountry = true; break; }
      }
      if (changedCountry) { await sleep(800); continue; }
      await sleep(300);
    }

    // Resume: only file inputs that look like a resume slot (or the page's only file input).
    const fresh = collectControls(document).filter(c => c.type === 'file');
    const files = fresh.length ? fresh : fileCtrls;
    for (const c of files) {
      const ctx = norm(c.label + ' ' + sectionHeadingFor(c.el) + ' ' + c.keys.join(' '));
      if (/cover letter|transcript/.test(ctx)) continue;
      if (/resume|\bcv\b/.test(ctx) || files.length === 1) {
        record(await uploadResume(c.el), 'Resume upload', c);
        break;
      }
    }
  }

  /* ------------------------------------------------------------------ reporting */
  function highlight(c, ok) {
    if (!settings.highlight) return;
    const el = c.type === 'choice' || c.type === 'date' ? c.el : (c.type === 'checkbox' ? (c.el.parentElement || c.el) : c.el);
    if (!el || !el.style) return;
    el.style.outline = ok ? '2px solid #22c55e' : '2px solid #f59e0b';
    el.style.outlineOffset = '2px';
  }

  function record(res, name, c) {
    if (!name || res === 'noop') return;
    if (res === 'filled') { report.filled.push(name); highlight(c, true); }
    else if (res === 'skipped' || res === 'same') report.kept.push(name);
    else if (res === 'failed') report.missed.push(name + ' (couldn’t fill it; please check)');
    else report.missed.push(name + ' (no matching option)');
  }

  function isEmpty(c) {
    switch (c.type) {
      case 'text': case 'native': return !c.el.value;
      case 'select': return PLACEHOLDER.test(norm(textOf(c.el)));
      case 'multi': return !selectedPills(c.el.closest('[data-automation-id^="formField"]') || c.el.parentElement.parentElement).length && !c.el.value;
      case 'choice': return !c.els.some(isChecked);
      case 'date': return !Object.values(c.parts).some(i => i && i.value);
      default: return false;
    }
  }
  function isRequired(c) {
    const el = c.type === 'choice' ? c.els[0] : (c.type === 'date' ? Object.values(c.parts)[0] : c.el);
    if (!el) return false;
    if (el.required || el.getAttribute('aria-required') === 'true' ||
      /\brequired\b/i.test(el.getAttribute('aria-label') || '')) return true;
    const lbl = (el.id && document.querySelector(`label[for="${esc(el.id)}"]`)) ||
      (fieldWrapper(el) && fieldWrapper(el).querySelector('label, legend'));
    return !!lbl && /\*\s*$/.test(textOf(lbl));
  }

  function markMissingRequired() {
    for (const c of collectControls(document)) {
      if (c.type === 'file' || c.type === 'checkbox') continue;
      if (isRequired(c) && isEmpty(c)) {
        report.required.push((c.label || c.keys[0] || 'Unnamed field').slice(0, 400));
        highlight(c, false);
      }
    }
  }

  function currentStep() {
    const s = document.querySelector('[data-automation-id="progressBarActiveStep"]');
    if (!s) return '';
    const labels = [...s.querySelectorAll('label')].map(textOf).filter(t => !/step \d+ of \d+/i.test(t));
    return labels[0] || textOf(s).replace(/current step \d+ of \d+/i, '').trim();
  }

  /* ------------------------------------------------------------------ sign-in */
  // Workday's Create Account and Sign In pages: the email box plus one or two password boxes.
  // Only used on Workday's own https domains, and only for boxes the user can see.
  function signInFields() {
    const usable = i => !!i && isVisible(i) && !offPage(i) && !i.disabled && !i.readOnly;
    const passwords = [...document.querySelectorAll('input[type="password"]')].filter(usable);
    if (!passwords.length) return null;
    const auto = id => { const el = document.querySelector(`input[data-automation-id="${id}"]`); return usable(el) ? el : null; };
    const words = el => labelFor(el) + ' ' + keysOf(el).join(' ');
    const password = auto('password') || passwords.find(p => !/verify|confirm|re.?enter/i.test(words(p))) || passwords[0];
    const verify = auto('verifyPassword') ||
      passwords.find(p => p !== password && /verify|confirm|re.?enter/i.test(words(p))) ||
      (passwords.length === 2 ? passwords.find(p => p !== password) : null);
    const email = auto('email') || [...document.querySelectorAll('input[type="email"], input[type="text"], input:not([type])')]
      .filter(usable).find(i => /e ?mail|user ?name/i.test(words(i))) || null;
    return { email, password, verify };
  }

  async function fillSignIn(account) {
    const f = signInFields();
    if (!f) return;
    const mail = account.email || profile.personal.email;
    if (f.email && mail) {
      handled.add(f.email);
      record(await fillText(f.email, mail), 'Sign-in email', { type: 'text', el: f.email });
    }
    if (!account.password) return;
    for (const [el, name] of [[f.password, 'Password'], [f.verify, 'Verify password']]) {
      if (!el) continue;
      handled.add(el);
      record(el.value ? 'same' : await fillText(el, account.password), name, { type: 'text', el });
    }
  }

  /* ------------------------------------------------------------------ next step */
  // Clicks Workday's "Save and Continue" after a step fills cleanly, then fills the next step.
  // It never clicks Submit: it stops on the Review step, and it only ever clicks a button whose
  // whole label is "Save and Continue", "Continue" or "Next".
  const NEXT_LABEL = /^(save and continue|continue|next)$/i;
  const STOP_LABEL = /submit|apply|send|finish|complete|sign in|create account/i;
  function nextButton() {
    const footer = [...document.querySelectorAll('button[data-automation-id="pageFooterNextButton"], button[data-automation-id="bottom-navigation-next-button"]')];
    const any = footer.length ? footer : [...document.querySelectorAll('[data-automation-id*="ooter"] button, [data-automation-id*="avigation"] button')];
    return any.find(b => {
      const label = textOf(b);
      return isVisible(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true' &&
        NEXT_LABEL.test(label) && !STOP_LABEL.test(label + ' ' + (b.getAttribute('aria-label') || ''));
    }) || null;
  }
  const isReviewStep = () => /review/i.test(currentStep());
  const isSignInStep = () => /create account|sign in/i.test(currentStep());
  function pageErrors() {
    return [...document.querySelectorAll('[data-automation-id="errorBanner"], [data-automation-id="errorMessage"], [data-automation-id="inputAlert"], [data-automation-id="errorHeading"]')]
      .filter(isVisible).map(textOf).filter(Boolean);
  }
  const quote = s => `“${s}”`;
  const REVIEW_MSG = 'You’ve reached Review. Check every answer, then click Submit yourself. The extension never submits.';

  function stopReason(r) {
    const step = currentStep();
    if (isReviewStep()) return REVIEW_MSG;
    if (r.error) return `Stopped: ${r.error}`;
    if (r.required.length) return `Stopped on ${quote(step)}: ${r.required.length} required question${r.required.length > 1 ? 's' : ''} need you (outlined in orange). Answer, then click Autofill to carry on.`;
    if (r.missed.length) return `Stopped on ${quote(step)}: ${r.missed.length} answer${r.missed.length > 1 ? 's' : ''} didn’t match the options. Check the page, then click Autofill to carry on.`;
    const errs = pageErrors();
    if (errs.length) return `Stopped on ${quote(step)}: ${errs[0].slice(0, 160)}`;
    return '';
  }

  let notify = msg => console.info('[Workday Autofill]', msg);
  let journey = false;

  async function advanceLoop(r) {
    try {
      for (let i = 0; i < 12; i++) {
        const why = stopReason(r);
        if (why) { notify(why); return; }
        const step = currentStep();
        await sleep(700);                       // let Workday validate the last field
        if (pageErrors().length || isReviewStep()) { notify(stopReason(r) || REVIEW_MSG); return; }
        const btn = nextButton();
        if (!btn) { notify(`Filled ${quote(step)}. No “Save and Continue” button found, so continue yourself.`); return; }
        notify(`Filled ${quote(step)}. Going to the next step…`);
        realClick(btn);
        await waitFor(() => currentStep() !== step || pageErrors().length > 0, 15000, 250);
        if (currentStep() === step) {
          const errs = pageErrors();
          notify(errs.length ? `Workday flagged a problem on ${quote(step)}: ${errs[0].slice(0, 160)}`
            : `Still on ${quote(step)} after Save and Continue. Check the page.`);
          return;
        }
        await sleep(1500);                      // let the new step render
        if (isReviewStep()) { notify(REVIEW_MSG); return; }
        r = await run();
        if (!r || r.busy || r.stale) return;
      }
      notify('Stopped after 12 steps. Check the page.');
    } finally {
      journey = false;
    }
  }

  // Entry point for the popup, shortcut and ⚡ button: fill this step, then (on Workday, with
  // the setting on) keep going step by step until Review, a problem, or a question that needs you.
  async function fillAndContinue(opts) {
    if (journey) return { busy: true };
    if (ON_WORKDAY && isReviewStep()) {
      notify(REVIEW_MSG);
      return { host: location.host, step: currentStep(), filled: [], kept: [], missed: [], required: [], note: REVIEW_MSG };
    }
    const r = await run(opts);
    if (!r || r.busy || r.notWorkday || r.error) return r;
    if (!ON_WORKDAY || !settings.autoNext || !currentStep() || isSignInStep()) return r;
    if (isReviewStep()) { r.note = REVIEW_MSG; notify(REVIEW_MSG); return r; }
    const why = stopReason(r);
    if (why) { r.note = why; return r; }
    if (!nextButton()) return r;
    journey = true;
    r.note = 'Continuing to the next step automatically. Watch the page; it stops at Review so you can submit.';
    advanceLoop(r);
    return r;
  }

  /* ------------------------------------------------------------------ main */
  let running = false;
  // opts.anyHost: the user confirmed filling a page that isn't on a Workday domain.
  async function run(opts) {
    if (running) return { busy: true };
    if (!contextAlive()) { teardown(); return { error: STALE_MSG, stale: true }; }
    const hasFields = document.querySelector('input:not([type="hidden"]), textarea, select, button[aria-haspopup="listbox"]');
    if (!hasFields) return null;
    if (!ON_WORKDAY && !(opts && opts.anyHost === true)) return { notWorkday: true, host: location.host };
    running = true;
    uploadedThisRun = false;
    try {
      const data = await chrome.storage.local.get(['profile', 'resume', 'account']);
      profile = wdaMergeProfile(data.profile);
      settings = profile.settings;
      resume = data.resume || null;
      report = { host: location.host, step: currentStep(), filled: [], kept: [], missed: [], required: [] };
      handled = new WeakSet();
      // Sign-in details are only ever typed on Workday's own https sites, never on a confirmed other site.
      const account = data.account || {};
      if (ON_WORKDAY && account.fill !== false) await fillSignIn(account);
      const hasLinkedInField = collectControls(document).some(c => /linkedin/i.test(c.keys.join(' ') + ' ' + c.label));
      await fillPanels(hasLinkedInField);
      await fillGlobal();
      markMissingRequired();
      return report;
    } catch (err) {
      if (isStaleError(err)) { teardown(); return Object.assign(report || {}, { error: STALE_MSG, stale: true }); }
      console.error('[Workday Autofill]', err);
      return Object.assign(report || {}, { error: String(err && err.message || err) });
    } finally {
      running = false;
    }
  }

  window.__wdAutofill = { run, fillAndContinue, alive: contextAlive, shutdown: () => teardown(), version: '1.5.2', _internals: { collectControls, scoreText, candidates, bestOption, getPanels, findAddButton } };

  /* ------------------------------------------------------------------ floating button + auto-run */
  if (window.top !== window || !ON_WORKDAY || !(window.chrome && chrome.storage)) return;

  // The button lives in a closed shadow root, and only real clicks count, so the page's own
  // scripts can't read the toast or start a fill without the user.
  let host, shadow, toastTimer;
  function showToast(html, ms = 7000) {
    if (!host) return;
    const t = shadow.getElementById('toast');
    t.innerHTML = html;
    t.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.style.display = 'none'; }, ms);
  }
  // Progress of the step-by-step fill. Stop messages stay up longer so they aren't missed.
  notify = msg => {
    if (!host) mountButton();
    showToast(escHtml(msg), /next step…$/.test(msg) ? 6000 : 25000);
  };
  function summaryHtml(r) {
    if (!r) return 'No form fields found on this page.';
    if (r.busy) return 'Already filling…';
    if (r.error) return `Error: ${escHtml(r.error)}`;
    let h = `<b>${r.filled.length}</b> filled`;
    if (r.kept.length) h += ` · ${r.kept.length} kept`;
    if (r.missed.length) h += ` · ${r.missed.length} unmatched`;
    const short = x => escHtml(x.length > 70 ? x.slice(0, 67) + '…' : x);
    if (r.note) return h + `<div class="tip">${escHtml(r.note)}</div>`;
    if (r.required.length) h += `<div class="req">Still required (${r.required.length}): ${r.required.slice(0, 4).map(short).join(' · ')}${r.required.length > 4 ? ' …' : ''}</div><div class="tip">Open the extension's popup to answer these once — they'll fill automatically next time.</div>`;
    return h;
  }

  async function runFromPage(e) {
    if (!e || !e.isTrusted) return;
    if (!contextAlive()) { showToast(escHtml(STALE_MSG), 25000); return; }
    const btn = shadow.getElementById('btn');
    btn.disabled = true; btn.textContent = 'Filling…';
    const r = await fillAndContinue();
    btn.disabled = false; btn.textContent = '⚡ Autofill';
    showToast(summaryHtml(r), r && r.note ? 25000 : 7000);
  }

  function mountButton() {
    if (host) return;
    // A button left behind by an old copy of this script (before an update) no longer works.
    const stale = document.getElementById('wda-floating-host');
    if (stale) stale.remove();
    host = document.createElement('div');
    host.id = 'wda-floating-host';
    const root = shadow = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `
      <style>
        .wrap{position:fixed;right:20px;bottom:20px;z-index:2147483647;font:13px/1.4 system-ui,Segoe UI,sans-serif;display:flex;flex-direction:column;align-items:flex-end;gap:8px}
        #btn{background:#005cb9;color:#fff;border:0;border-radius:22px;padding:10px 16px;font-weight:600;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.25)}
        #btn:hover{background:#004a96} #btn:disabled{opacity:.7;cursor:wait}
        #toast{display:none;max-width:300px;background:#111827;color:#f9fafb;border-radius:10px;padding:10px 12px;box-shadow:0 4px 14px rgba(0,0,0,.3)}
        .req{margin-top:6px;color:#fcd34d}
        .tip{margin-top:6px;color:#9ca3af;font-size:12px}
        #x{background:none;border:0;color:#6b7280;cursor:pointer;font-size:11px;padding:0}
      </style>
      <div class="wrap"><div id="toast"></div><button id="btn" title="Fill this step with your saved profile (Alt+Shift+F)">⚡ Autofill</button><button id="x" title="Hide until next page load">hide</button></div>`;
    root.getElementById('btn').addEventListener('click', runFromPage);
    root.getElementById('x').addEventListener('click', () => { host.remove(); host = null; });
    document.documentElement.appendChild(host);
  }
  function unmountButton() { if (host) { host.remove(); host = null; } }

  let stepTimer = null, lastStep = '';
  function watchSteps(on) {
    clearInterval(stepTimer);
    if (!on) return;
    stepTimer = setInterval(async () => {
      if (!contextAlive()) { teardown(); return; }
      const s = currentStep();
      if (journey) { lastStep = s; return; }      // the step-by-step fill is driving
      if (!s || s === lastStep || running) return;
      lastStep = s;
      if (/review|create account|sign in/i.test(s)) return;
      await sleep(1500);
      const r = await fillAndContinue();
      if (host && r && !r.busy) showToast(`Auto-filled “${escHtml(s)}”: ` + summaryHtml(r), r.note ? 25000 : 7000);
    }, 1500);
  }

  async function applySettings() {
    const { profile: p } = await chrome.storage.local.get('profile');
    const s = wdaMergeProfile(p).settings;
    if (s.floatingButton) mountButton(); else unmountButton();
    watchSteps(s.autoRunOnStep);
  }
  const onStorage = (ch, area) => { if (area === 'local' && ch.profile && contextAlive()) applySettings(); };
  teardown = () => {
    clearInterval(stepTimer);
    unmountButton();
    try { chrome.storage.onChanged.removeListener(onStorage); } catch (_) {}
  };
  applySettings().catch(() => {});
  chrome.storage.onChanged.addListener(onStorage);
})();
