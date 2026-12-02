// Service worker: opens the profile form on first install and handles the keyboard shortcut.
importScripts('profile-defaults.js');

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason === 'install') {
    const { profile } = await chrome.storage.local.get('profile');
    if (!profile) await chrome.storage.local.set({ profile: WDA_DEFAULT_PROFILE });
    chrome.runtime.openOptionsPage();
  }
  // Workday tabs that were already open still run the previous copy of the fill script, which an
  // install, update or reload cuts off ("Extension context invalidated"). Give them a fresh copy,
  // so the ⚡ button keeps working without refreshing the page.
  await refreshOpenTabs();
});

async function refreshOpenTabs() {
  const matches = (chrome.runtime.getManifest().content_scripts || []).flatMap(c => c.matches || []);
  if (!matches.length) return;
  const tabs = await chrome.tabs.query({ url: matches }).catch(() => []);
  for (const tab of tabs) {
    chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['profile-defaults.js', 'content.js'] })
      .catch(() => {});   // e.g. a tab that is still loading or was closed
  }
}

// Injects the engine into every frame of the tab and runs a fill. The shortcut only fills
// frames on Workday's own domains; other sites need the confirmation shown in the popup.
async function runAutofill(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    files: ['profile-defaults.js', 'content.js']
  });
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => (window.__wdAutofill ? window.__wdAutofill.fillAndContinue() : null)
  });
  return results.map(r => r.result).filter(Boolean);
}

chrome.commands.onCommand.addListener(async command => {
  if (command !== 'autofill-page') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) runAutofill(tab.id).catch(err => console.warn('Workday Autofill:', err));
});

// No chrome.runtime.onMessage listener on purpose: nothing outside the extension's own
// popup and options pages can ask it to do anything.
