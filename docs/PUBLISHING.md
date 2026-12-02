# Publishing Workday Autofill

There are two ways to share the extension. They work together:

| | GitHub | Chrome Web Store |
|---|---|---|
| **What it gives you** | A public home for the code, documentation, issues and release downloads | One-click install for anyone, with automatic updates |
| **Cost** | Free | One-time $5 developer registration fee |
| **How people install it** | Download the zip → **Load unpacked** (Developer mode) | **Add to Chrome** |
| **Review** | None, live immediately | Google reviews each version (usually a few days) |

No server is needed for either. Each person's profile is stored only in their own browser, which keeps it private and costs nothing to run.

---

## Part 1 — Put the project on GitHub

### 1. Create the repository
1. Sign in at <https://github.com> and click **+ → New repository**.
2. Set **Repository name** to `workday-autofill` and **Description** to *Fill Workday job applications in one click from a profile you save once.*
3. Set it to **Public**.
4. Leave **Add a README**, **.gitignore** and **license** **unticked**, because this folder already has them.
5. Click **Create repository** and keep the page open. It shows your repository URL, `https://github.com/<you>/workday-autofill.git`.

### 2. Push the code

Open PowerShell in the project folder (the one that contains `manifest.json`) and run the commands below. Replace `<you>` with your GitHub username.

```powershell
git init -b main
```
```powershell
git config user.name "Your Name"
```
```powershell
git config user.email "you@example.com"
```
GitHub can hide your real email: use the `…@users.noreply.github.com` address shown under **GitHub → Settings → Emails**.
```powershell
git add .
```
```powershell
git commit -m "Workday Autofill v1.5.2"
```
```powershell
git remote add origin https://github.com/<you>/workday-autofill.git
```
```powershell
git push -u origin main
```

The first push opens a browser window to sign in to GitHub. If the GitHub CLI is installed, `gh auth login` also works.

> **Before you push**, check that `git status` doesn't list any personal files. Profile exports (`workday-autofill-profile*.json`) and zips are already excluded by `.gitignore`.

### 3. Turn on GitHub's security features
In the repository, open **Settings**:
- **Security → Advanced Security** (called *Code security* on some accounts): turn on **Private vulnerability reporting**, so people can report problems privately as described in `SECURITY.md`. Also turn on **Secret scanning** and **Push protection** if they're offered; they block a push that contains a password or key.
- **Branches → Add branch ruleset** for `main`: tick **Restrict deletions** and **Block force pushes**, so the history can't be rewritten or deleted by mistake.
- **Actions → General:** this project has no workflows. Set **Actions permissions** to **Disable actions** until you need them.

On your GitHub account, turn on **two-factor authentication** (**Settings → Password and authentication**). Anyone who gets into your account could publish a malicious version.

### 4. Polish the repository page
On the repository page, click the ⚙ next to **About**:
- **Website:** leave empty for now. Add the Chrome Web Store link later.
- **Topics:** `chrome-extension`, `workday`, `autofill`, `job-application`, `job-search`, `manifest-v3`.

### 5. Publish a release with a download
1. Build the zip:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/package.ps1
   ```
   This creates `dist\workday-autofill-v1.5.2.zip`.
2. On GitHub, open **Releases → Draft a new release**.
3. Under **Choose a tag**, type `v1.5.2` and choose *Create new tag on publish*.
4. Set **Title** to `v1.5.2`. For the **description**, paste the 1.5.2 section of `CHANGELOG.md`.
5. Drag `dist\workday-autofill-v1.5.2.zip` into **Attach binaries** and click **Publish release**.

The README's **Releases** link now points to this download.

### Shipping an update later
1. Make your changes.
2. Bump `"version"` in `manifest.json` and the badge in `README.md`, and add a `CHANGELOG.md` entry.
3. Commit and push:
   ```powershell
   git add .
   ```
   ```powershell
   git commit -m "v1.6.0: <what changed>"
   ```
   ```powershell
   git push
   ```
4. Run `scripts/package.ps1` and publish a new release with the new zip.

---

## Part 2 — Publish on the Chrome Web Store

Publishing **Public** makes the extension searchable in the store and installable by anyone with one click. Chrome then updates it automatically.

### Before you start
- **Put the code on GitHub first (Part 1).** The store needs a public privacy-policy link, and `PRIVACY.md` on GitHub is that link: `https://github.com/<you>/workday-autofill/blob/main/PRIVACY.md`.
- **Pick the name.** The store's policies don't allow names that could be mistaken for an official product, and a trademark owner can have a listing taken down. A name that leads with "Workday" is the most common reason this kind of extension is rejected. Something like **"Autofill for Workday Job Applications"** or **"Job Application Autofill (for Workday)"** is safer. To rename:
  1. Change `"name"` and `"default_title"` in `manifest.json`.
  2. Change the headings in `popup.html` and `options.html`.
  3. Re-run `scripts/store-assets.ps1` so the screenshots show the new name.

  The description already says *Not affiliated with Workday, Inc.*
- **Use a Google account you're happy to publish under.** Its developer name, and in some regions its contact details, appear on the listing. Many people create a separate Google account for publishing.
- **Turn on 2-Step Verification** on that Google account (<https://myaccount.google.com/security>). The store requires it before you can publish.

### 1. Register as a developer (once)
1. Open the **Chrome Web Store Developer Dashboard**: <https://chrome.google.com/webstore/devconsole>.
2. Sign in, accept the developer agreement, and pay the one-time **US $5** registration fee.
3. Open the **Account** tab:
   - **Publisher name:** the name shown on the listing. Your own name or a project name both work.
   - **Contact email:** add it and click the verification link Google emails you. You can't publish until it's verified.
   - **Trader / non-trader declaration** (required by EU law): choose **Non-trader** for a free personal open-source project. Choose **Trader** if you're publishing as a business. Traders must show an address and phone number on the listing.

### 2. Upload the package
1. Build the zip:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/package.ps1
   ```
2. In the dashboard, click **+ New item** and upload `dist\workday-autofill-v<version>.zip`.

### 3. Store listing tab

| Field | What to enter |
|---|---|
| **Description** | The text below |
| **Category** | Productivity → **Tools** |
| **Language** | English |
| **Store icon** (128×128) | `icons/icon128.png` |
| **Screenshots** (1280×800, up to 5) | `docs/store/1-profile.png` through `docs/store/5-privacy.png`, in that order |
| **Small promo tile** (440×280) | `docs/store/promo-tile-440x280.png` |
| **Marquee promo tile** (1400×560) | Leave empty. Only used if Google features the extension |
| **Official URL** | Leave empty (needs a verified domain) |
| **Homepage URL** | `https://github.com/<you>/workday-autofill` |
| **Support URL** | `https://github.com/<you>/workday-autofill/issues` |

The images in `docs/store/` are 24-bit PNGs at the exact sizes the store accepts. To regenerate them after changing the UI or name, run:
```powershell
powershell -ExecutionPolicy Bypass -File scripts/store-assets.ps1
```

Description:

```
Applying to jobs on Workday? Stop typing the same details into every application.

Enter your information once — contact details, work history, education, skills, resume and answers to common questions. Then, on any Workday application, click the extension (or the ⚡ button on the page) and the current step fills itself in.

• Fills text boxes, dropdowns, searchable lists, Yes/No buttons, checkboxes, dates and resume upload
• Adds Work Experience and Education rows for you
• Answers common application questions — and remembers your answer to any new question after you answer it once
• Fills your Workday sign-up and sign-in pages, then works through the steps for you with Save and Continue
• Never submits: it stops at Review so you check everything and click Submit yourself
• Private: your data stays in your browser. No account, no server, no tracking
• Careful: only fills fields you can see, and asks before filling any site outside Workday

Open source: https://github.com/<you>/workday-autofill
Not affiliated with Workday, Inc.
```

### 4. Privacy practices tab

**Single purpose description:**
```
Fills job-application forms on Workday career sites with information the user has saved in the extension.
```

**Permission justifications:**

| Permission | Justification |
|---|---|
| `storage` | Saves the user's profile (contact details, work history, answers) locally so it can be reused on every application. |
| `unlimitedStorage` | The user's resume file is stored locally so it can be attached to applications; resumes can exceed the default storage quota. |
| `activeTab` | Fills the application form on the current tab when the user clicks the extension. |
| `scripting` | Injects the form-filling script into the current tab and its frames when the user clicks the extension, including company career pages that embed Workday. |
| Host permissions | Shows the Autofill button on Workday application pages (`https://*.myworkdayjobs.com`, `*.myworkdaysite.com`, `*.myworkday.com`, `*.workday.com`) and fills forms that Workday loads inside frames. |

**Are you using remote code?** **No.** All code is included in the package.

**Data usage.** Tick each type of data the extension handles, even though it never leaves the device:
- ☑ **Personally identifiable information:** name, address, email, phone.
- ☑ **Authentication information:** the Workday sign-in password the user can save.
- ☑ **Health information:** the optional disability self-identification answer.
- ☐ Financial and payment information, ☐ Personal communications, ☐ Location, ☐ Web history, ☐ User activity, ☐ Website content.

Then tick all three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** `https://github.com/<you>/workday-autofill/blob/main/PRIVACY.md`

### 5. Test instructions tab
Reviewers can't easily reach a real application without an account, so tell them how to try it:
```
No login is needed for the extension itself.
1. After install, the profile form opens. Enter a name, email and phone (any test values) — it saves automatically.
2. Open any job on a Workday careers site (*.myworkdayjobs.com), click Apply → Apply Manually, and create a candidate account on that site.
3. On the "My Information" step, click the extension icon → "Autofill this page". Fields fill and are outlined in green.
The extension never submits anything. A mock page for testing without an account is in the GitHub repository: tests/mock-application-questions.html.
```

### 6. Distribution tab
- **Payments:** Free of charge.
- **Visibility:** **Public**, so anyone can find and install it. Choose **Unlisted** for link-only access, or **Private** for testers.
- **Distribution:** **All regions**.

### 7. Submit
1. Click **Submit for review**.
2. Choose **Publish automatically after review** (the default), or defer it and press **Publish** yourself.

Reviews usually take from a few days to a couple of weeks. Extensions that handle personal data can take longer. You'll get an email when it's approved or if changes are needed. If it's rejected, the email names the policy. Fix that, upload again and resubmit.

### 8. After approval
- Copy the store link (`https://chromewebstore.google.com/detail/<id>`) into:
  - the README's **Install → From the Chrome Web Store** section
  - the GitHub **About → Website** field
- **To publish an update:**
  1. Bump `"version"` in `manifest.json`.
  2. Run `scripts/package.ps1`.
  3. In the dashboard, open **Package → Upload new package**, then **Submit for review**.

  Installed copies update automatically within a few hours of approval.
- **Watch for policy emails.** Google sometimes asks for clarification months later. Reply within the deadline or the listing may be taken down.

### Optional — Microsoft Edge Add-ons
The same zip works for Edge. Register free at <https://partner.microsoft.com/dashboard/microsoftedge> and submit it there too.
