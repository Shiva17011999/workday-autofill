// Shared default profile. Loaded by the service worker, the options page and the content script.
// Answers may list fallbacks separated by "|" — the first one that matches an option on the page wins.
var WDA_DEFAULT_PROFILE = {
  personal: {
    firstName: '', middleName: '', lastName: '',
    email: '',
    phoneType: 'Mobile',
    phoneCountry: 'United States of America',
    phoneNumber: '', phoneExtension: ''
  },
  address: {
    line1: '', line2: '', city: '', state: '', postalCode: '', county: '',
    country: 'United States of America'
  },
  links: { linkedin: '', github: '', portfolio: '', other: '' },
  application: {
    source: 'LinkedIn|Job Board|Online Job Board|Website',
    previousWorker: 'No',
    salary: '',
    startDate: ''
  },
  work: [],
  education: [],
  skills: '',
  languages: [{ language: 'English', native: true, proficiency: 'Fluent|Advanced|Native' }],
  eeo: {
    gender: '',
    ethnicity: '',
    hispanic: '',
    veteran: '',
    disability: ''
  },
  // Application-question rules, checked top to bottom against the question text.
  // Matching ignores case and punctuation ("non-compete" is also seen as "non compete").
  qa: [
    { id: 'sponsorship', match: 'sponsorship|immigration filing|visa status|require.*visa', answer: 'No' },
    // e.g. "If employed by us, will your legal work authorization come from a visa or Employment Authorization Document (work permit)?"
    { id: 'visa-ead', match: 'authorization come from|employment authorization document|\\bead\\b|on a visa|work permit', answer: 'No' },
    { id: 'authorized', match: 'legally authorized|authorized to work|eligible to work|right to work', answer: 'Yes' },
    { id: 'export-control', match: 'export control|citizen.{0,3}national.{0,5}resident|embargoed|sanctioned countr', answer: 'No' },
    { id: 'us-government', match: 'employee of the (united states|us|u s|federal)? ?government|government (official|employee)|federal employee', answer: 'No' },
    { id: 'current-employee', match: 'are you (a |an )?current .{0,30}employee|currently employed (by|with|at) (us|the company)', answer: 'No' },
    { id: 'relocate', match: 'relocat', answer: 'Yes' },
    { id: 'non-compete', match: 'non.?compete|non.?solicitation|restrictive covenant', answer: 'No' },
    { id: 'workday-system', match: 'use or work on the workday|work(ed)? (on|with|in) (the )?workday|workday (system|experience)', answer: 'Yes' },
    { id: 'age-18', match: '18 years|age of 18|at least 18', answer: 'Yes' },
    { id: 'travel', match: 'willing to travel|able to travel', answer: 'Yes' },
    { id: 'hybrid-onsite', match: 'hybrid|on.?site|in.?office|commut', answer: 'Yes' },
    { id: 'background-check', match: 'background check|background investigation|drug (test|screen)', answer: 'Yes' },
    { id: 'relative', match: 'relative|related to anyone|family member.*employ', answer: 'No' },
    { id: 'referral', match: 'referred by|employee referral|were you referred', answer: 'No' }
  ],
  qaVersion: 3,
  settings: {
    overwrite: false,        // replace values that are already filled in
    autoAdd: true,           // click "Add" to create Work Experience / Education rows
    autoNext: true,          // after a clean fill, click "Save and Continue"; always stops at Review
    floatingButton: true,    // show the floating "Autofill" button on Workday pages
    autoRunOnStep: false,    // fill automatically whenever a new step loads
    acceptTerms: false,      // tick "I agree / I consent" checkboxes
    highlight: true          // outline filled fields green and missed required ones orange
  }
};

if (typeof window !== 'undefined') window.WDA_DEFAULT_PROFILE = WDA_DEFAULT_PROFILE;

// The question patterns version 1 shipped with, so saved profiles can be upgraded in place.
var WDA_QA_V1 = {
  'legally authorized|authorized to work|eligible to work|right to work': 'authorized',
  'sponsorship|visa status|require.*visa': 'sponsorship',
  '18 years|age of 18|at least 18': 'age-18',
  'willing to relocate|open to relocation|relocate': 'relocate',
  'willing to travel': 'travel',
  'non-compete|non-solicitation|restrictive covenant': 'non-compete',
  'relative|related to anyone|family member.*employ': 'relative',
  'government official|government employee': 'us-government'
};

// Saved profiles keep their own question rules. When the defaults gain new rules, add them
// (keeping the user's answers and any rules they wrote themselves), and upgrade untouched
// version-1 patterns to the improved ones.
function wdaUpgradeQA(storedQA, storedVersion) {
  const defaults = WDA_DEFAULT_PROFILE.qa;
  const qa = (Array.isArray(storedQA) ? storedQA : []).map(r => Object.assign({}, r));
  if ((storedVersion || 1) >= WDA_DEFAULT_PROFILE.qaVersion) return qa;
  for (const r of qa) {
    const id = r.id || WDA_QA_V1[r.match];
    const def = id && defaults.find(x => x.id === id);
    if (def) { r.id = def.id; if (WDA_QA_V1[r.match]) r.match = def.match; }
  }
  // New rules go where they sit in the defaults (sponsorship before authorization, etc.).
  defaults.forEach((def, i) => {
    if (qa.some(r => r.id === def.id)) return;
    const prevId = i > 0 ? defaults[i - 1].id : null;
    const at = prevId ? qa.findIndex(r => r.id === prevId) + 1 : 0;
    qa.splice(at > 0 ? at : (i === 0 ? 0 : qa.length), 0, Object.assign({}, def));
  });
  return qa;
}

// Profiles can come from an imported file, so keep only the expected shapes: plain objects of
// text / numbers / true-false, arrays of those objects, no special keys, and bounded sizes.
var WDA_BAD_KEYS = ['__proto__', 'constructor', 'prototype'];
function wdaCleanValue(v) {
  if (typeof v === 'string') return v.slice(0, 20000);
  if (typeof v === 'number') return Number.isFinite(v) ? v : '';
  if (typeof v === 'boolean') return v;
  return undefined;
}
function wdaCleanObject(o) {
  const out = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
  for (const k of Object.keys(o)) {
    if (WDA_BAD_KEYS.indexOf(k) !== -1) continue;
    const v = wdaCleanValue(o[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
function wdaCleanList(a) {
  return Array.isArray(a) ? a.slice(0, 200).filter(x => x && typeof x === 'object' && !Array.isArray(x)).map(wdaCleanObject) : [];
}

// Merge stored data over the defaults so new fields added in later versions always exist.
function wdaMergeProfile(stored) {
  const d = JSON.parse(JSON.stringify(WDA_DEFAULT_PROFILE));
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return d;
  for (const k of Object.keys(d)) {
    if (!Object.prototype.hasOwnProperty.call(stored, k) || k === 'qaVersion' || k === 'qa') continue;
    if (Array.isArray(d[k])) d[k] = wdaCleanList(stored[k]);
    else if (d[k] && typeof d[k] === 'object') d[k] = Object.assign(d[k], wdaCleanObject(stored[k]));
    else { const v = wdaCleanValue(stored[k]); if (v !== undefined) d[k] = v; }
  }
  const storedQA = Array.isArray(stored.qa) ? wdaCleanList(stored.qa) : null;
  d.qa = wdaUpgradeQA(storedQA || d.qa, storedQA ? stored.qaVersion : d.qaVersion);
  d.qaVersion = WDA_DEFAULT_PROFILE.qaVersion;
  return d;
}
