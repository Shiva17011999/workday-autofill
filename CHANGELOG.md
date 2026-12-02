# Changelog

All notable changes to this project are documented here. Versions follow [Semantic Versioning](https://semver.org/).

## [1.5.2] — 2026-12-01
### Fixed
- **Self-identification date showed "Invalid Date".** On some Workday sites the month, day and year boxes share one container. The extension clicked the month box before typing the day, so the day's digits landed in the month (e.g. `01/DD/2026`).
  - Each part of a date is now clicked and typed on its own, and the result is checked.
  - If Workday didn't take it, the whole date is typed as a person would (MMDDYYYY).
  - A date that still can't be set is reported as needing you, rather than counted as filled.

### Changed
- The date on **Voluntary Self-Identification of Disability** is always set to today's date. A wrong or half-filled date there is corrected too.

## [1.5.1] — 2026-12-01
### Fixed
- **"Error: Extension context invalidated."** Reloading or updating the extension (↻ or **Update** in `chrome://extensions`) while a Workday application was open left the old copy of the fill script in the page. The ⚡ button and Autofill kept using that copy, which could no longer reach your saved profile.
  - Open Workday tabs now get a fresh copy as soon as the extension is installed, updated or reloaded, and it replaces the old one and its button.
  - If a page still has an old copy, you get a plain message asking you to refresh the page instead of the raw error.
- Saving questions in the profile form doesn't need a reload. They're read fresh on every Autofill click.

## [1.5.0] — 2026-12-01
### Added
- **Workday sign-in.** A new section at the top of the profile form holds your sign-in email and password. They're typed into Workday's **Create Account** and **Sign In** pages, including the *Verify New Password* box. You click Create Account or Sign In yourself.
  - The password is stored only in this browser and is never included in Export.
  - It's only typed into visible password boxes on Workday's own `https://` sites, never on a site you confirmed with *Fill this site anyway*.
- **Step by step to Review.** After a step fills with nothing left to answer, the extension clicks **Save and Continue** and fills the next step. It keeps going until the **Review** step, then stops so you can check everything and click **Submit** yourself.
  - It also stops when a required question needs you, an answer doesn't match the options, or Workday shows an error.
  - It only ever clicks a button labelled exactly *Save and Continue*, *Continue* or *Next*, never Submit.
  - It's on by default. Turn it off under **Settings**.

### Changed
- A step with a resume box no longer counts as a problem when you haven't saved a resume.

## [1.4.0] — 2026-12-01
### Security
- **Sites outside Workday's domains are filled only after you confirm.** The popup shows the site's address and asks before typing anything into it. The keyboard shortcut and the floating button only fill Workday pages. Workday frames embedded in a company's own careers page are still filled straight away.
- **Hidden fields are never filled.** Fields that are positioned off the page or are only a pixel or two in size are skipped, so a page can't collect details you never saw being typed. On sites outside Workday, the resume is only attached to a visible file field.
- Workday pages are matched on `https://` only.
- The on-page ⚡ button ignores clicks made by the page's own scripts, and its message box can't be read by the page.
- Imported profile files are checked: unexpected value types, special keys and oversized values are dropped, and the resume must be a real `data:` file.
- Question patterns longer than 300 characters are matched as plain text, so a pasted or imported pattern can't freeze the page.
- Removed an unused internal message handler from the background script.

## [1.3.1] — 2026-12-01
### Fixed
- Question rules no longer match unrelated questions. In 1.3.0, the plain-text matching split rules on every `|`, including inside built-in patterns. Fragments such as "the" or "at" then counted as whole words, so a default rule could answer a question it wasn't written for, often with "Yes". Rules now split only on top-level `|`, and ignore fragments shorter than 3 characters.

## [1.3.0] — 2026-12-01
### Added
- **My questions & answers.** Add any application question and your answer in the profile form. New rows go to the top, so they are checked first.
- **Automatic saving.** The profile form saves as you type, with a *Saving… / Saved ✓* indicator.
- Answers saved from the popup appear immediately in an open profile form.

### Changed
- Pasted questions match even with punctuation such as `(i.e., work permit)?`.

## [1.2.0] — 2026-12-01
### Fixed
- Dropdown questions whose only accessible name was "Select One Required" are now identified by the question text shown above them. Some employers build their application questions this way.
- Invisible helper inputs that widgets use behind the scenes are no longer typed into.

### Added
- **Answer once.** The popup lists required questions it couldn't answer, each with an answer box. **Save answers & fill again** stores them as rules.
- Default rules for visa / Employment Authorization Document work authorization, and for "Are you a current *company* employee?".

## [1.1.0] — 2026-12-01
### Added
- Default answers for common Workday application questions: relocation, non-compete, Workday system usage, U.S. export control, U.S. government employment, hybrid / on-site, background check, referral.
- Saved profiles are upgraded automatically when new default question rules ship. Your own answers and rules are kept.

### Changed
- Your question rules take priority over built-in label guesses.
- Voluntary disclosure answers are dropdowns with Workday's standard US wording.

## [1.0.0] — 2026-12-01
### Added
- First release. A profile form and one-click filling of Workday application steps: personal information, address, phone, work experience, education, languages, websites, skills, resume upload, application questions, voluntary disclosures and self-identification.
