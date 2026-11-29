# Paperleaf

A quiet, e-ink style PDF reader that runs in the browser. Upload PDFs, read them, bookmark pages; every file stays in the browser in IndexedDB — no account and no server.

Open `index.html` through a local web server (or the GitHub Pages link) and drop a PDF on the shelf.

## Run locally

```
python3 -m http.server 8080
```

Then open http://localhost:8080

## Deploy

The site is plain static files (no build step), plus a vendored pdf.js in `vendor/`. GitHub Pages serves it from the repository root.

---

# Codelore (`codelore/`)

A second product lives in this repo: **Codelore** — an Unvibe-style AI code explainer for India. AI writes everyone's code; Codelore tells the story behind it. Select any code, press Ctrl+U, and get a plain-language explanation in Hindi, Hinglish, Tamil, Telugu, and more. Free beta first, browser version as fallback.

*Every line has a lore.*

The `codelore/` folder holds its product landing page: plain static files (HTML/CSS/JS, no build step), with a working browser demo mode, a 9-language switcher, and an OS-aware download section.

## Run locally

```
cd codelore
python3 -m http.server 8081
```

Then open http://localhost:8081

## TODO before launch

- Wire the waitlist form to a backend (Supabase `waitlist` table) — see the comment in `codelore/js/main.js`.
- Point the download cards at real release URLs and publish SHA-256 checksums once beta builds exist.
- Update `og:` meta tags with the deployed domain; check `codelore.app` availability and run a formal trademark search (a small Kerala LLP runs an unrelated "CodeLore" SQL app on Play, and two small open-source projects share the name).
