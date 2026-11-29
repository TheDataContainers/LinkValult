# LinkVault Launch Playbook (Chrome Web Store, GitHub & Product Hunt)

This playbook sequences launching **LinkVault** as a free, open-source, privacy-verifiable Chrome extension and web workbench.

---

## Phase 1: Pre-Launch Packaging & Verification

1. **Build the unpacked extension & Chrome Web Store kit**:
   ```bash
   npm install
   npm run build:extension
   npm run build:cws-assets
   ```
   - `extension-dist/` contains the tested unpacked extension.
   - `cws-assets/` contains:
     - `linkvault-cws-upload.zip` (upload directly to the Chrome Web Store Developer Dashboard)
     - `store-icon-128.png` (`128x128` PNG with `16px` safe transparent margin)
     - `small-promo-440x280.png` (`440x280` 24-bit opaque PNG)
     - `marquee-1400x560.png` (`1400x560` 24-bit opaque PNG)
     - `screenshot-1-workbench-1280x800.png` & `screenshot-2-privacy-1280x800.png`
2. **Deploy the Public Landing & Privacy Page**:
   - Deploy the Vite build (`npm run build` -> `dist/`) to Vercel, Netlify, or Cloudflare Pages.
   - Use `https://<your-domain>/#privacy` as both your **Website** and **Privacy Policy URL** inside the Chrome Web Store Developer Dashboard.

---

## Phase 2: Chrome Web Store Submission

1. Register a Chrome Web Store Developer account ($5 one-time fee).
2. Upload `cws-assets/linkvault-cws-upload.zip`.
3. Paste the Single Purpose statement, Privacy Practices answers (`Zero data collected`, `No remote code`), and permission justifications from `docs/CHROME_WEB_STORE.md`.
4. Upload `store-icon-128.png`, `small-promo-440x280.png`, and the `1280x800` screenshots (you can also capture live browser screenshots of your own `dashboard.html` workbench with real non-sensitive posts).
5. Submit for review (typical review: 2–5 business days).

---

## Phase 3: GitHub Open-Source Release (`v2.1.0`)

1. Push the repository to GitHub with `README.md`, `LICENSE` (MIT), `PRIVACY.md`, `CONTRIBUTING.md`, and `.github/ISSUE_TEMPLATE/dom-selector-broken.md`.
2. Tag and publish a GitHub Release (`v2.1.0`) attaching `cws-assets/linkvault-cws-upload.zip` so developer users can inspect and sideload it directly from Releases.
3. Add repository topics: `chrome-extension`, `manifest-v3`, `obsidian`, `notion`, `linkedin`, `local-first`, `knowledge-management`.

---

## Phase 4: Product Hunt & Creator Launch Day

### Product Hunt Listing Copy
- **Name**: `LinkVault`
- **Tagline (≤ 60 chars)**: `Local-first backup for LinkedIn saved posts → Obsidian & Notion`
- **Topics**: `Chrome Extensions`, `Productivity`, `Open Source`, `Privacy`
- **First Maker Comment (Template)**:
  > Hey Product Hunt! I built LinkVault because I had years of saved LinkedIn posts trapped in an infinite scroll feed, and I didn't want to hand my session cookies or browsing history to a cloud scraper.
  >
  > LinkVault is an open-source Manifest V3 extension that runs 100% inside your browser:
  > - Incremental top-down sync with canonical URL + Activity URN deduplication
  > - One-click exports to Obsidian Vault (`.zip`), Notion Database (`.csv`), Markdown, JSON, and PostgreSQL SQL
  > - Built-in **Privacy & Data Safety** tab where you can inspect exact local storage bytes and wipe everything anytime.
  >
  > Zero servers, zero telemetry, MIT licensed. Would love your feedback!

### LinkedIn / X Launch Post Outline
1. **Hook**: "Years of saved LinkedIn posts are basically write-only unless you own the data locally."
2. **Trust angle**: Highlight scoped `linkedin.com/my-items/*` access, 0 external API calls, and live local storage inspection inside the extension.
3. **Workflow payoff**: Show a 20-second screen recording going from `Saved Posts -> Scan -> Obsidian Vault / Notion Database`.
4. **CTA**: Link to the Chrome Web Store listing + GitHub repo.

---

## Phase 5: Post-Launch Maintenance Cadence (Weeks 1–4)

- **Week 1**: Triage any DOM selector drift reported via the GitHub DOM issue template (`content.js` / `exporters.ts`).
- **Week 2**: Add optional user-requested export columns or Obsidian folder grouping (by month or primary tag).
- **Week 3–4**: Publish a changelog release (`v1.4.0`) summarizing community fixes and store feedback.
