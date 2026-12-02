# Workday Autofill

**Fill Workday job applications in one click.** Enter your details once in a simple form. On any Workday application, click the extension (or the âš¡ button on the page) and the current step fills itself in: your contact details, work history, education, skills, resume, application questions and voluntary disclosures.

![Version](https://img.shields.io/badge/version-1.5.2-005cb9) ![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4) ![License: MIT](https://img.shields.io/badge/license-MIT-green)

> **Not affiliated with Workday, Inc.** "Workday" is a trademark of Workday, Inc. This is an independent, open-source tool for job seekers.

<p align="center">
  <img src="docs/images/profile-form.png" alt="The profile form, where you enter your details once" width="720">
</p>

## Contents
- [Features](#features)
- [Install](#install)
- [Quick start](#quick-start)
- [Your questions & answers](#your-questions--answers)
- [What gets filled](#what-gets-filled)
- [Settings](#settings)
- [Privacy](#privacy)
- [Security](#security)
- [Troubleshooting](#troubleshooting)
- [How it works](#how-it-works)
- [Development](#development)
- [Contributing](#contributing)
- [License](#license)

## Features

- **One profile, every application:** it works on any company's Workday careers site (`*.myworkdayjobs.com`, `*.myworkdaysite.com`, `*.myworkday.com`), and on company career pages that embed Workday when you click the extension.
- **Fills every kind of field:** text boxes, Workday dropdowns, searchable multi-selects ("How did you hear about us", skills, field of study), Yes/No radio buttons, checkboxes, dates and resume upload.
- **Adds rows for you:** it clicks Workday's **Add** button to create as many Work Experience, Education, Language and Website rows as you've saved.
- **Answers application questions:** it comes with sensible answers to common questions (work authorization, sponsorship, relocation, non-compete, export control, â€¦), and you can add your own.
- **Signs you up:** it types your saved email and password into Workday's Create Account and Sign In pages.
- **Goes step by step to Review:** after a step fills cleanly, it clicks **Save and Continue** and fills the next one. It stops at **Review**, so you always check and submit yourself.
- **Learns new questions:** when a required question isn't recognised, the popup asks you once and remembers your answer for every application after that.
- **Safe by default:**
  - It never submits. It stops at the Review step, and on any step where a question needs you or Workday shows an error.
  - It doesn't overwrite what's already filled.
  - It outlines filled fields in green and anything still required in orange.
- **Private:** everything stays in your browser. There is no server, account or tracking.
- **Careful with other sites:** it fills Workday's own domains directly, and asks you first on any other site. It never fills hidden fields.
- **Saves as you type,** and you can export or import your profile as a backup.

## Install

### From the Chrome Web Store
_Coming soon._ Once published, install it with one click and Chrome keeps it up to date automatically.

### From GitHub (2 minutes)
1. Download the latest `workday-autofill-vX.Y.Z.zip` from the [**Releases**](../../releases/latest) page and unzip it.
   Or clone this repository: `git clone` it, or click **Code â†’ Download ZIP**.
2. Open `chrome://extensions` in Chrome. It also works in Edge (`edge://extensions`), Brave and other Chromium browsers.
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and select the unzipped folder, the one that contains `manifest.json`.
5. Pin it: click the puzzle-piece icon in the toolbar, then the pin next to **Workday Autofill**.

Keep the folder after installing: Chrome runs the extension from it. To update to a newer version, replace the files in that folder, then click â†» on the extension card in `chrome://extensions`. Your saved profile is kept.

## Quick start

1. **Fill in your profile.** The form opens when you install. You can reopen it any time from the extension, with **âœŽ Edit my information**.
   - At the top, add the email and password you use for Workday job sites.
   - Add your details, jobs, education and skills, and upload your resume.

   It saves automatically.
2. **Open a Workday job and click Apply.** On the **Create Account** or **Sign In** page, click the extension and choose **âš¡ Autofill this page**. Your email and password are filled in; click **Create Account** or **Sign In** yourself.
3. **On the first application step,** click **âš¡ Autofill this page** again. You can also click the floating **âš¡ Autofill** button on the page, or press **Alt+Shift+F**. The extension fills the step, clicks **Save and Continue**, and carries on through the steps.
4. **If it stops on a step,** a message on the page says why: a question needs you, or Workday flagged something. Fix it and click Autofill to carry on.
5. **On Review,** it stops. Check every answer, then click **Submit** yourself.

<p align="center">
  <img src="docs/images/popup.png" alt="The popup after filling a step, with two questions waiting for an answer" width="300">
</p>

## Your questions & answers

Every employer asks a few of its own questions. You can teach the extension your answers in two ways:

- **From the popup:** after a fill, any required question it couldn't answer is listed with an answer box. Type your answer and click **Save answers & fill again**.
- **From the profile form:** open **My questions & answers**, click **+ Add question**, type a few words from the question (or paste the whole question) and your answer.

<p align="center">
  <img src="docs/images/questions-answers.png" alt="The My questions & answers section of the profile form" width="720">
</p>

How matching works:

- **Plain words** match when the question contains them, ignoring case and punctuation. For example, `notice period` matches "What is your notice period with your current employer?".
- **Alternatives** are separated with `|`. For example, `sponsorship|visa` matches either word.
- **Answers are matched to the options on the page,** so `Yes` picks "Yes", "Yes, I am authorizedâ€¦" and similar. Text boxes get the answer as typed.
- **The list is checked top to bottom,** and your own questions go to the top.
- **Advanced:** the left side is also treated as a [regular expression](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions), e.g. `require.*visa`.

> âš ï¸ **Check the built-in default answers** before you apply. Defaults such as *sponsorship: No* or *authorized to work: Yes* may not be true for you. Application answers are statements you make to an employer.

<p align="center">
  <img src="docs/images/filled-questions.png" alt="An Application Questions step filled by the extension, with green outlines on each answer" width="720">
</p>

## What gets filled

| Workday step | Fields |
|---|---|
| Autofill with Resume | Resume upload |
| Create Account / Sign In | Email, password and *Verify New Password*, from **Workday sign-in**. You click the button yourself. |
| My Information | Country, legal name, address, state (`TN` or `Tennessee` both work), postal code, email, phone type, country code and number, "How did you hear about us?", "Previously worked here?" |
| My Experience | Work experience (title, company, location, dates, description, "I currently work here"), education (school, degree, field of study, GPA, years), languages, websites, LinkedIn, skills, resume |
| Application Questions | Your **questions & answers** list. Defaults cover: sponsorship / immigration filing, visa- or EAD-based work authorization, authorized to work, U.S. export control, U.S. government employment, current employee, relocation, non-compete, Workday experience, 18+, travel, hybrid / on-site, background check, relatives, referral |
| Voluntary Disclosures / Self Identify | Gender, Hispanic or Latino, race / ethnicity, veteran status, disability, name, the date (always today's, even if the box already has a date), and the terms checkbox (only if you allow it in Settings) |

Dropdown answers can list fallbacks separated by `|`, because companies word their options differently. For example, `I am not a protected veteran|I am not a veteran`. The first one that exists on the page is chosen.

## Settings

| Setting | Default | What it does |
|---|---|---|
| Click "Add" for rows | On | Creates as many Work Experience / Education / Language rows as you've saved |
| Floating âš¡ button | On | Shows the Autofill button on Workday pages |
| Continue to the next step | On | After a step fills with nothing left to answer, clicks **Save and Continue** and fills the next step. Always stops at **Review**. |
| Fill automatically on each step | Off | Fills as soon as a new application step loads |
| Overwrite existing values | Off | When off, anything already filled (by you or by Workday's resume parser) is left alone, so running it twice is safe |
| Outline fields | On | Green for filled, orange for required fields still empty |
| Tick "I agree / I consent" boxes | Off | Lets the extension accept terms checkboxes for you |

**Export / Import** (top-right of the profile form) saves your whole profile, resume included, as a JSON file. Use it as a backup or to move to another computer. Keep that file private.

## Privacy

Everything you enter is stored only in your own browser (`chrome.storage.local`). The extension has no server and no analytics, and it sends your data nowhere. It only types it into the application page you're on, when you ask it to. Uninstalling removes all of it. See the full [privacy policy](PRIVACY.md).

| Permission | Why it's needed |
|---|---|
| `storage`, `unlimitedStorage` | Save your profile and resume in your browser |
| `activeTab`, `scripting` | Fill the page you're on when you click the extension |
| Workday domains | Show the âš¡ button and fill forms inside Workday pages and frames |

## Security

- **No remote code.** Everything runs from the files in this repository, with no dependencies, build step or network requests.
- **Asks before filling other sites.** On Workday domains (`https://*.myworkdayjobs.com`, `*.myworkdaysite.com`, `*.myworkday.com`, `*.workday.com`) it fills when you click. Anywhere else, the popup shows the site's address and waits for you to confirm.
- **Skips hidden fields.** Fields that are hidden, off the page or only a pixel or two in size are never filled, so a page can't quietly collect details you didn't see.
- **Never submits.** Apart from answering fields (dropdowns, options, checkboxes), the only buttons it clicks are Workday's *Add* buttons and, with **Continue to the next step** on, a button labelled exactly *Save and Continue*, *Continue* or *Next*. It stops on the **Review** step and never clicks Submit, Create Account or Sign In.
- **Your Workday password:**
  - It's typed only into visible password boxes on Workday's own `https://` sites, never on a site you confirmed with *Fill this site anyway*.
  - It's never included in **Export**.
  - Use a password you don't use anywhere else.
- **Your profile and password are stored unencrypted** in the browser's extension storage, like most extension data. Anyone with access to your computer account could read it. The exported profile file is plain JSON, so keep it private and don't attach it to issues.

Found a vulnerability? Please report it privately; see [SECURITY.md](SECURITY.md).

## Troubleshooting

| Problem | Fix |
|---|---|
| **"0 filled"** or a question isn't answered | Answer it in the popup (**Save answers & fill again**), or add it under **My questions & answers**. If a standard field such as name or email isn't filled, please [open an issue](../../issues) with a screenshot. |
| **"Couldn't match an option"** | The company words its options differently. Edit your answer, or add a fallback with `\|`. |
| **Dates aren't right** | Workday's date boxes vary between companies. Check them before continuing. |
| **Nothing happens on a company's own careers domain** | Click the extension's **Autofill this page** button. The floating âš¡ button only appears on Workday's own domains. |
| **"This page isn't on a Workday domain"** | The popup asks before filling any site outside Workday's domains. Check the address it shows, and click **Fill this site anyway** only if you trust it. |
| **"Manifest file is missing" when loading** | Select the folder that contains `manifest.json`, not the folder above it. |
| **"Extension context invalidated"** or *"was updated or reloaded"* | The extension was reloaded (â†» or **Update** in `chrome://extensions`) while a Workday tab was open. Since 1.5.1 open Workday tabs are refreshed automatically; if you still see it, press **F5** on the application page. Adding or editing questions never needs a reload. They're used on the next Autofill click. |
| **My profile disappeared** | Removing the extension, or loading it from a different folder, starts a fresh profile. **Import** your exported backup. |

## How it works

The extension is plain JavaScript, with no build step and no dependencies.

- **Finding fields:** `content.js` looks at every field on the current step. It identifies each one first by Workday's stable element ids and `data-automation-id` values (e.g. `name--legalName--firstName`, `workExperience-3--jobTitle`). If that fails, it uses the visible question text, including questions shown above a dropdown that isn't linked to its label.
- **Filling them:** it fills each field the way a person would. It types into text boxes with real input events, opens Workday's dropdowns and clicks the matching option, and searches multi-selects and picks the result. It ticks radios and checkboxes, types dates segment by segment, and attaches the resume through a `DataTransfer`.
- **Matching options:** they are scored on whole words, with synonyms (`USA` â†” `United States of America`, state codes â†” names, `Yes` â†” `true`), so small wording differences don't matter.

| File | Purpose |
|---|---|
| `manifest.json` | Chrome extension manifest (MV3) |
| `content.js` | Fill engine: field discovery, matching and filling, plus the floating button |
| `profile-defaults.js` | Default profile, default question rules, and upgrades for saved profiles |
| `options.html/.css/.js` | Profile form (auto-saves) |
| `popup.html/.css/.js` | Toolbar popup: fill, results, and answering new questions |
| `background.js` | Opens the form on install; keyboard shortcut |
| `tests/` | Mock Workday page and demo harness (not part of the packaged extension) |
| `scripts/package.ps1` | Builds the release / Web Store zip |
| `scripts/store-assets.ps1` | Renders the Web Store screenshots and promo tile into `docs/store/` |
| `docs/` | Publishing guide and screenshots |

## Development

```bash
git clone <this repository>
cd workday-autofill
python -m http.server 8765        # any static server works
```

- **Test sign-in and step-by-step filling:** open `http://localhost:8765/tests/mock-journey.html?auto=1`. It runs Create Account â†’ My Information â†’ Application Questions and stops at Review. `window.__submitted` must stay `0`.
- **Test the self-identification date:** open `http://localhost:8765/tests/mock-date.html?autorun=1`. Both date boxes must show today's date.
- **Test the engine without a Workday account:** open `http://localhost:8765/tests/mock-application-questions.html` and run `await __wdAutofill.run({ anyHost: true })` in DevTools, or add `?autorun=1` to the URL.
- **Preview the profile form or popup with demo data:** open `http://localhost:8765/tests/demo.html?page=options` (or `?page=popup`).
- **Try your changes in Chrome:** **Load unpacked** the repository folder, then click â†» on the extension card after each change.
- **Regenerate the Web Store images:** `powershell -ExecutionPolicy Bypass -File scripts/store-assets.ps1` (needs Chrome and Python).
- **Build a release zip:** `powershell -ExecutionPolicy Bypass -File scripts/package.ps1` creates `dist/workday-autofill-v<version>.zip` with `manifest.json` at the root.

Publishing steps for GitHub releases and the Chrome Web Store are in [docs/PUBLISHING.md](docs/PUBLISHING.md).

## Contributing

Issues and pull requests are welcome. These help most:

- **A Workday field that isn't filled:** a screenshot of the step, plus the field's HTML (right-click the field â†’ **Inspect** â†’ right-click the element â†’ **Copy â†’ Copy outerHTML**). Remove any personal details first.
- **New default question rules:** add them to `profile-defaults.js` with a new `id`, and bump `qaVersion` so existing users receive them.
- Please test changes against the pages in `tests/`, and record them in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE). Free to use, modify and share.
