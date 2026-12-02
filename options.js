// Profile form: loads the saved profile, edits it, saves it to chrome.storage.local.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const LISTS = {
    work: { blank: () => ({ title: '', company: '', location: '', current: false, start: '', end: '', description: '' }), title: (e, i) => e.title || e.company ? `${e.title || 'Job'}${e.company ? ' · ' + e.company : ''}` : `Job ${i + 1}` },
    education: { blank: () => ({ school: '', degree: '', field: '', gpa: '', start: '', end: '' }), title: (e, i) => e.school || `School ${i + 1}` },
    languages: { blank: () => ({ language: '', proficiency: 'Fluent|Advanced', native: false }) },
    qa: { blank: () => ({ match: '', answer: '' }) }
  };

  let profile = null;
  let resume = null;
  let dirty = false;

  const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  const setPath = (obj, path, val) => {
    const keys = path.split('.');
    let o = obj;
    keys.slice(0, -1).forEach(k => { o = o[k] = o[k] || {}; });
    o[keys[keys.length - 1]] = val;
  };

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.hidden = true; }, 2200);
  }

  // Every change is saved automatically a moment after you stop typing.
  let saveTimer = null;
  let lastWritten = '';
  function markDirty(on = true) {
    dirty = on;
    $('#saveBtn').classList.toggle('dirty', on);
    $('#saveBtn').textContent = on ? 'Saving…' : 'Saved ✓';
    if (on) { clearTimeout(saveTimer); saveTimer = setTimeout(() => persist(), 600); }
  }

  /* ---------- simple fields ---------- */
  // Selects: map a saved answer onto its option. Answers saved before these were dropdowns
  // (or imported from a file) match on their first wording; anything else stays as a "saved" choice.
  function setSelect(sel, v) {
    v = v == null ? '' : String(v);
    $$('option[data-saved]', sel).forEach(o => o.remove());
    const first = s => s.split('|')[0].trim().toLowerCase();
    const opt = [...sel.options].find(o => o.value === v) ||
      (v && [...sel.options].find(o => o.value && first(o.value) === first(v)));
    if (opt) { sel.value = opt.value; return; }
    const o = new Option(`${v.split('|')[0]} (saved answer)`, v);
    o.dataset.saved = '1';
    sel.add(o, 1);
    sel.value = v;
  }

  function fillSimple() {
    for (const el of $$('[data-path]')) {
      const v = getPath(profile, el.dataset.path);
      if (el.type === 'checkbox') el.checked = !!v;
      else if (el.tagName === 'SELECT') setSelect(el, v);
      else el.value = v == null ? '' : v;
    }
  }
  function readSimple() {
    for (const el of $$('[data-path]')) setPath(profile, el.dataset.path, el.type === 'checkbox' ? el.checked : el.value.trim());
  }

  /* ---------- repeaters ---------- */
  function renderList(kind) {
    const host = $(`#${kind}-list`);
    host.innerHTML = '';
    const items = profile[kind] || [];
    if (!items.length) {
      host.innerHTML = `<div class="empty">Nothing added yet.</div>`;
      return;
    }
    items.forEach((item, i) => {
      const node = $(`#tpl-${kind}`).content.firstElementChild.cloneNode(true);
      node.dataset.index = i;
      if (item.id) node.dataset.id = item.id;
      for (const el of $$('[data-f]', node)) {
        const v = item[el.dataset.f];
        if (el.type === 'checkbox') el.checked = !!v; else el.value = v == null ? '' : v;
      }
      const title = $('.item-title', node);
      if (title && LISTS[kind].title) title.textContent = LISTS[kind].title(item, i);
      const cur = $('[data-f="current"]', node);
      if (cur) $('[data-f="end"]', node).disabled = cur.checked;
      host.appendChild(node);
    });
  }

  function readList(kind) {
    profile[kind] = $$(`#${kind}-list .repeat-item`).map(node => {
      const item = node.dataset.id ? { id: node.dataset.id } : {};
      for (const el of $$('[data-f]', node)) item[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value.trim();
      return item;
    });
  }

  // Reads the form as-is (blank rows included, so row positions stay in step with the page).
  function readAll() {
    readSimple();
    Object.keys(LISTS).forEach(readList);
  }

  // What gets stored: the form minus rows that were added but left empty.
  function cleaned() {
    const p = JSON.parse(JSON.stringify(profile));
    p.qa = p.qa.filter(r => r.match || r.answer);
    p.languages = p.languages.filter(l => l.language);
    return p;
  }

  async function persist() {
    clearTimeout(saveTimer);
    readAll();
    const p = cleaned();
    lastWritten = JSON.stringify(p);
    await chrome.storage.local.set({ profile: p });
    markDirty(false);
  }

  document.addEventListener('click', e => {
    const add = e.target.closest('[data-add]');
    if (add) {
      const kind = add.dataset.add;
      readAll();
      // Custom questions go to the top so they are checked before the built-in ones.
      const atTop = kind === 'qa';
      if (atTop) profile[kind].unshift(LISTS[kind].blank()); else profile[kind].push(LISTS[kind].blank());
      renderList(kind);
      const items = $$(`#${kind}-list .repeat-item`);
      const row = atTop ? items[0] : items[items.length - 1];
      if (row) { row.scrollIntoView({ block: 'center', behavior: 'smooth' }); const f = $('input, textarea', row); if (f) f.focus(); }
      markDirty();
      return;
    }
    const item = e.target.closest('.repeat-item');
    if (!item) return;
    const kind = item.parentElement.id.replace(/-list$/, '');
    const i = Number(item.dataset.index);
    if (e.target.closest('[data-remove]')) {
      readAll();
      profile[kind].splice(i, 1);
      renderList(kind);
      markDirty();
    } else if (e.target.closest('[data-move]')) {
      const d = Number(e.target.closest('[data-move]').dataset.move);
      readAll();
      const arr = profile[kind];
      if (i + d < 0 || i + d >= arr.length) return;
      [arr[i], arr[i + d]] = [arr[i + d], arr[i]];
      renderList(kind);
      markDirty();
    }
  });

  /* ---------- Workday sign-in: stored apart from the profile and never exported ---------- */
  const acct = { email: $('#accountEmail'), password: $('#accountPassword'), fill: $('#accountFill') };
  const isAcctField = el => el === acct.email || el === acct.password || el === acct.fill;
  let acctTimer = null;
  function renderAccount(a) {
    a = a || {};
    acct.email.value = a.email || '';
    acct.password.value = a.password || '';
    acct.fill.checked = a.fill !== false;
  }
  async function writeAccount() {
    clearTimeout(acctTimer); acctTimer = null;
    await chrome.storage.local.set({ account: { email: acct.email.value.trim(), password: acct.password.value, fill: acct.fill.checked } });
    if (!dirty) $('#saveBtn').textContent = 'Saved ✓';
  }
  function saveAccountSoon() {
    $('#saveBtn').textContent = 'Saving…';
    clearTimeout(acctTimer);
    acctTimer = setTimeout(writeAccount, 500);
  }
  $('#pwToggle').addEventListener('click', () => {
    const show = acct.password.type === 'password';
    acct.password.type = show ? 'text' : 'password';
    $('#pwToggle').textContent = show ? 'Hide' : 'Show';
    $('#pwToggle').setAttribute('aria-pressed', String(show));
  });

  document.addEventListener('input', e => {
    if (isAcctField(e.target)) { saveAccountSoon(); return; }
    if (e.target.closest('main') && !e.target.matches('input[type="file"]')) markDirty();
  });
  document.addEventListener('change', e => {
    if (isAcctField(e.target)) { saveAccountSoon(); return; }
    if (e.target.matches('[data-f="current"]')) {
      const end = $('[data-f="end"]', e.target.closest('.repeat-item'));
      end.disabled = e.target.checked;
    }
    if (e.target.closest('main') && !e.target.matches('input[type="file"]')) markDirty();
  });

  /* ---------- resume ---------- */
  function renderResume() {
    const info = $('#resumeInfo');
    if (resume && resume.name) {
      info.textContent = `📄 ${resume.name} · ${Math.round((resume.size || 0) / 1024)} KB`;
      info.classList.add('has');
      $('#resumeRemove').hidden = false;
    } else {
      info.textContent = 'No resume saved.';
      info.classList.remove('has');
      $('#resumeRemove').hidden = true;
    }
  }

  $('#resumeFile').addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) { toast('That file is over 20 MB — please choose a smaller one.'); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      resume = { name: f.name, type: f.type || 'application/octet-stream', size: f.size, dataUrl: reader.result };
      await chrome.storage.local.set({ resume });
      renderResume();
      toast('Resume saved');
    };
    reader.readAsDataURL(f);
    e.target.value = '';
  });
  $('#resumeRemove').addEventListener('click', async () => {
    resume = null;
    await chrome.storage.local.remove('resume');
    renderResume();
    toast('Resume removed');
  });

  /* ---------- save / export / import ---------- */
  async function save() {
    await persist();
    toast('Profile saved ✓');
  }
  $('#saveBtn').addEventListener('click', save);
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
  });
  // Don't lose the last keystrokes if the tab is closed during the short save delay.
  window.addEventListener('pagehide', () => { if (dirty) persist(); if (acctTimer) writeAccount(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) persist(); if (document.hidden && acctTimer) writeAccount(); });

  // Answers saved from the popup ("Save answers & fill again") show up here straight away.
  if (chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.profile || dirty) return;
      const incoming = changes.profile.newValue;
      if (!incoming || JSON.stringify(incoming) === lastWritten) return;
      profile = wdaMergeProfile(incoming);
      render();
    });
  }

  $('#exportBtn').addEventListener('click', () => {
    readAll();
    const blob = new Blob([JSON.stringify({ wdaExport: 1, profile: cleaned(), resume }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'workday-autofill-profile.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });

  $('#importFile').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const p = data.profile || data;
      if (!p || typeof p !== 'object' || !(p.personal || p.address || p.work)) throw new Error('Not a Workday Autofill profile file');
      profile = wdaMergeProfile(p);
      await chrome.storage.local.set({ profile });
      const r = data.resume;
      if (r && typeof r.dataUrl === 'string' && /^data:[\w.+-]+\/[\w.+-]+;base64,/.test(r.dataUrl) && r.dataUrl.length < 30 * 1024 * 1024) {
        resume = { name: String(r.name || 'resume.pdf').slice(0, 200), type: String(r.type || 'application/pdf').slice(0, 100), size: Number(r.size) || 0, dataUrl: r.dataUrl };
        await chrome.storage.local.set({ resume });
      }
      render();
      markDirty(false);
      toast('Profile imported ✓');
    } catch (err) {
      toast('Import failed: ' + err.message);
    }
  });

  function render() {
    fillSimple();
    Object.keys(LISTS).forEach(renderList);
    renderResume();
  }

  (async () => {
    const data = await chrome.storage.local.get(['profile', 'resume', 'account']);
    profile = wdaMergeProfile(data.profile);
    resume = data.resume || null;
    render();
    renderAccount(data.account);
    markDirty(false);
  })();
})();
