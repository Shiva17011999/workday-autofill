# Security Policy

Workday Autofill handles personal information (contact details, work history, a resume and optional self-identification answers), so security reports are taken seriously.

## Supported versions

Only the latest release gets security fixes. The Chrome Web Store updates installed copies automatically. If you installed from GitHub, download the newest release.

## Reporting a vulnerability

**Please don't open a public issue for a security problem.** Report it privately instead:

1. Open this repository's **Security** tab.
2. Click **Report a vulnerability**.

Please include:
- the extension version (shown in `chrome://extensions`)
- what an attacker could do
- the steps to reproduce it, such as a minimal HTML page

Don't include anyone's real personal data.

You should get a reply within 7 days. Once a fix is released, you'll be credited in the changelog unless you'd prefer not to be.

## What counts

These are in scope:
- A web page getting profile data it shouldn't, for example through hidden fields, frames or the on-page button.
- A web page making the extension act without the user's click.
- The extension clicking Submit, or any button other than those listed under Design notes.
- The saved password being typed anywhere other than a Workday sign-in page.
- Script injection into the extension's popup or profile pages.
- A crafted profile file doing something harmful when imported.
- Anything that sends data off the user's device.

These are out of scope:
- Someone with access to the user's computer account reading the profile. Extension storage isn't encrypted, as the README explains.
- A site the user explicitly confirmed with **Fill this site anyway** receiving the visible fields it asked for.
- What employers do with an application the user submits.

## Design notes

- No remote code, no dependencies and no network requests. All data stays in `chrome.storage.local`.
- Host permissions cover Workday's `https://` domains only. Any other site is filled only after the user clicks the extension and confirms the site's address.
- Fields that are hidden, positioned off the page or only a pixel or two in size are never filled.
- The saved Workday password is only typed into visible password boxes on Workday's own `https://` domains. It's never filled on other sites, even confirmed ones. It's stored apart from the profile and left out of Export.
- Apart from answering fields (dropdowns, options, checkboxes), the only buttons the extension clicks are Workday's *Add* buttons and, if the setting is on, a footer button labelled exactly *Save and Continue*, *Continue* or *Next*. It stops on the Review step and never clicks Submit, Create Account or Sign In.
- The on-page button sits in a closed shadow root and ignores clicks made by scripts.
- Imported profiles are type-checked and size-limited before they are saved.
- Manifest V3's default content security policy applies, which blocks inline and remote scripts in extension pages.
