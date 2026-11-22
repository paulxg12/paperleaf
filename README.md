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
