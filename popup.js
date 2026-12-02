(() => {
  const $ = s => document.querySelector(s);
  const escHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  $('#editBtn').addEventListener('click', () => { chrome.runtime.openOptionsPage(); window.close(); });

  async function loadProfile() {
    const { profile: stored, resume } = await chrome.storage.local.get(['profile', 'resume']);
    const p = stored || {};
    const name = [p.personal && p.personal.firstName, p.personal && p.personal.lastName].filter(Boolean).join(' ');
    $('#who').textContent = name ? `Filling as ${name}` : 'No profile yet — add your information first.';
    const checks = [
      ['Name', name],
      ['Email', p.personal && p.personal.email],
      ['Phone', p.personal && p.personal.phoneNumber],
      ['Address', p.address && p.address.line1 && p.address.city],
      ['Resume', resume && resume.name],
      ['Experience', p.work && p.work.length],
      ['Education', p.education && p.education.length]
    ];
    $('#checklist').innerHTML = checks.map(([l, ok]) => `<span class="chip ${ok ? 'ok' : 'no'}">${l}</span>`).join('');
    if (!name) $('#fillBtn').textContent = '⚡ Autofill this page (profile is empty)';
  }

  function list(title, items) {
    if (!items.length) return '';
    return `<h4>${title}</h4><ul>${items.map(i => `<li>${escHtml(i)}</li>`).join('')}</ul>`;
  }

  // Same normalisation the fill engine uses when it compares question text.
  const norm = s => String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9+]+/g, ' ').trim();
  // A rule pattern from the question itself: its first 14 words, as literal text.
  const patternFor = q => norm(q).split(' ').slice(0, 14).join(' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function teachForm(required) {
    if (!required.length) return '';
    const rows = required.map((q, i) => `
      <div class="teach-row">
        <div class="q" title="${escHtml(q)}">${escHtml(q.length > 140 ? q.slice(0, 137) + '…' : q)}</div>
        <input data-q="${i}" list="dl-teach" placeholder="Your answer (e.g. Yes, No, 120000)">
      </div>`).join('');
    return `<h4>Still required — answer once, filled every time after</h4>
      <div class="teach">${rows}</div>
      <datalist id="dl-teach"><option value="Yes"><option value="No"></datalist>
      <button id="teachBtn" class="teach-btn">Save answers &amp; fill again</button>`;
  }

  let lastRequired = [];
  function showResults(results) {
    const box = $('#result');
    box.hidden = false;
    // Pages outside Workday's domains are only filled after the user confirms the address.
    const blocked = results.filter(r => r && r.notWorkday);
    results = results.filter(r => r && !r.notWorkday);
    if (blocked.length && !results.some(r => r && !r.busy)) {
      const hosts = [...new Set(blocked.map(r => r.host))];
      box.innerHTML = `<div>This page isn’t on a Workday domain:</div>` +
        `<div class="host-warn">${hosts.map(escHtml).join('<br>')}</div>` +
        `<div class="muted small">Only fill it if you trust this site — your details will be typed into its form.</div>` +
        `<button id="anyHostBtn" class="teach-btn">Fill this site anyway</button>`;
      $('#anyHostBtn').addEventListener('click', () => runFill(false, true));
      return;
    }
    const frames = results.filter(r => r && !r.busy);
    if (!frames.length) {
      box.innerHTML = results.some(r => r && r.busy) ? 'Already filling — give it a second.'
        : 'No application form found on this page. Open a Workday application step (e.g. “My Information”) and try again.';
      return;
    }
    const all = k => [...new Set(frames.flatMap(r => r[k] || []))];
    const filled = all('filled'), kept = all('kept'), missed = all('missed'), required = all('required');
    lastRequired = required;
    const step = frames.map(r => r.step).find(Boolean);
    const err = frames.map(r => r.error).find(Boolean);
    const note = frames.map(r => r.note).find(Boolean);
    box.innerHTML =
      (step ? `<div class="muted small">Step: ${escHtml(step)}</div>` : '') +
      `<div class="stat"><span class="g">${filled.length} filled</span><span class="m">${kept.length} already set</span>` +
      `<span class="a">${required.length} need you</span></div>` +
      (err ? `<h4>Error</h4><div>${escHtml(err)}</div>` : '') +
      (note ? `<div class="note">${escHtml(note)}</div>` : '') +
      teachForm(required) +
      list('Couldn’t match an option — check the wording of your answer', missed) +
      list('Filled', filled);
    const tb = $('#teachBtn');
    if (tb) tb.addEventListener('click', saveTaught);
  }

  async function saveTaught() {
    const answers = [...document.querySelectorAll('.teach input[data-q]')]
      .map(inp => ({ q: lastRequired[Number(inp.dataset.q)], a: inp.value.trim() }))
      .filter(x => x.q && x.a);
    if (!answers.length) { $('#pageNote').textContent = 'Type at least one answer first.'; return; }
    const { profile: stored } = await chrome.storage.local.get('profile');
    const profile = wdaMergeProfile(stored);
    for (const { q, a } of answers) {
      const match = patternFor(q);
      const existing = profile.qa.find(r => r.match === match);
      if (existing) existing.answer = a;
      else profile.qa.unshift({ match, answer: a });   // your own answers are checked first
    }
    await chrome.storage.local.set({ profile });
    $('#pageNote').textContent = `Saved ${answers.length} answer${answers.length > 1 ? 's' : ''} — you can edit them under “My questions & answers”.`;
    await runFill(true, lastAnyHost);
  }

  let lastAnyHost = false;
  async function runFill(keepNote, anyHost) {
    lastAnyHost = anyHost === true;
    const btn = $('#fillBtn');
    btn.disabled = true;
    btn.textContent = 'Filling…';
    if (!keepNote) $('#pageNote').textContent = '';
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !/^https?:/.test(tab.url || 'https:')) throw new Error('Open a job application page first.');
      await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['profile-defaults.js', 'content.js'] });
      const res = await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        func: anyHost => (window.__wdAutofill ? window.__wdAutofill.fillAndContinue({ anyHost }) : null),
        args: [anyHost === true]
      });
      showResults(res.map(r => r.result).filter(Boolean));
    } catch (err) {
      $('#result').hidden = false;
      $('#result').textContent = /Cannot access|cannot be scripted|chrome:\/\//i.test(err.message)
        ? 'Chrome doesn’t allow extensions on this page.'
        : /context invalidated/i.test(err.message)
          ? 'The extension was just updated. Refresh this page (F5), then click Autofill again.'
          : err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = '⚡ Autofill this page';
    }
  }

  $('#fillBtn').addEventListener('click', () => runFill(false));

  loadProfile();
})();
