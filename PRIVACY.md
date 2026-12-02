# Privacy Policy — Workday Autofill

_Last updated: 1 December 2026 (version 1.5.0)_

Workday Autofill is a browser extension that fills job-application forms on Workday career sites using information you type into it. This policy explains what it does with that information.

## The short version

**Your data never leaves your browser.** The extension has no server, no account, no analytics and no tracking. The developers cannot see, collect or receive anything you enter.

## What the extension stores

Everything you enter in the extension's profile form is stored **only on your own computer**, in Chrome's extension storage (`chrome.storage.local`):

- **Contact and identity details:** name, email, phone, address.
- **Workday sign-in details,** if you enter them: the email and password you use on Workday job sites. They are kept apart from your profile and are never included in **Export**.
- **Work history, education, skills, languages and links.**
- **Your resume file,** if you upload one.
- **Voluntary self-identification answers,** if you choose to fill them in: gender, ethnicity, veteran status, disability.
- **Your answers to application questions,** and your settings.

This data is not synced to your Google account and is not sent anywhere by the extension.

## How the data is used

The only use is to type your information into the job-application page you have open, when you click **Autofill**, press the keyboard shortcut, or turn on automatic filling. The data goes into that page exactly as if you had typed it yourself. What the employer's site does with an application you submit is governed by that employer's own privacy policy.

## What the extension does not do

- It does not send your data to the developers or any third party.
- It does not sell, share or transfer your data.
- It does not use your data for advertising, credit-worthiness or any purpose other than filling forms you ask it to fill.
- It does not read or record your browsing history.
- It does not run on any site unless the site is a Workday site (`https://*.myworkdayjobs.com`, `*.myworkdaysite.com`, `*.myworkday.com`, `*.workday.com`) or you click the extension on that page. On a site outside those domains, it asks you to confirm the site's address before filling anything.
- It never fills fields that are hidden from you.
- It only types your Workday password into password boxes on Workday's own `https://` sites.
- It never submits an application. It stops at the Review step so you can check and submit it yourself.

## Permissions and why they are needed

| Permission | Why |
|---|---|
| `storage`, `unlimitedStorage` | To save your profile and resume in your browser (resumes can be larger than the default storage limit). |
| `activeTab`, `scripting` | To fill the page you are on when you click the extension. |
| Host access to Workday domains | To show the ⚡ Autofill button on Workday application pages and fill forms that load inside frames. |

## Removing your data

- **Clear part of it:** delete or change fields in the profile form, or remove your resume with **Remove**.
- **Clear all of it:** uninstall the extension (`chrome://extensions` → **Remove**). Chrome deletes all of its stored data.
- **Keep a copy:** **Export** saves your profile to a file on your computer, which you control. Your Workday password is left out of it.

## Changes

If this policy changes, the new version will be published in this file, with an updated date.

## Contact

Questions about this policy: open an issue in the project's GitHub repository.
