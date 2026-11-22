import * as pdfjs from '../vendor/pdf.min.mjs';
import * as store from './store.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;

const $ = (selector) => document.querySelector(selector);
const MAX_PAGE_W = 900;
const NIGHT_KEY = 'paperleaf:night';
const ZOOM_KEY = 'paperleaf:zoom';

const ui = {
  library: $('#library'),
  reader: $('#reader'),
  shelf: $('#shelf'),
  empty: $('#empty'),
  shelfCount: $('#shelf-count'),
  fileInput: $('#file-input'),
  addBtn: $('#add-btn'),
  nightButtons: [$('#night-btn'), $('#night-btn-reader')].filter(Boolean),
  backBtn: $('#back-btn'),
  docTitle: $('#doc-title'),
  docSub: $('#doc-sub'),
  pages: $('#pages'),
  panel: $('#panel'),
  tocList: $('#toc-list'),
  marksList: $('#marks-list'),
  tabs: [...document.querySelectorAll('.tab')],
  progressFill: $('#progress-fill'),
  hudPage: $('#hud-page'),
  hudPct: $('#hud-pct'),
  zoomIn: $('#zoom-in'),
  zoomOut: $('#zoom-out'),
  zoomLabel: $('#zoom-label'),
  tocBtn: $('#toc-btn'),
  markBtn: $('#mark-btn'),
  toast: $('#toast'),
};

const state = {
  docs: [],
  doc: null,
  pdf: null,
  pageEls: [],
  ratio: 1.414,
  page: 1,
  offsetRatio: 0,
  zoom: 1,
  token: 0,
  observer: null,
  queue: [],
  rendering: 0,
  saveTimer: 0,
};

let night = localStorage.getItem(NIGHT_KEY) === '1';

/* ---------- small helpers ---------- */

function uid() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

let toastTimer = 0;
function toast(message, ms = 2600) {
  ui.toast.textContent = message;
  ui.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { ui.toast.hidden = true; }, ms);
}

function applyNight() {
  document.documentElement.classList.toggle('night', night);
  for (const button of ui.nightButtons) {
    button.textContent = night ? 'Day' : 'Night';
    button.setAttribute('aria-pressed', String(night));
  }
  localStorage.setItem(NIGHT_KEY, night ? '1' : '0');
}

/* ---------- library ---------- */

function bookCard(doc) {
  const card = document.createElement('article');
  card.className = 'book';
  card.dataset.id = doc.id;

  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'book-open';
  open.dataset.action = 'open';

  const cover = document.createElement('div');
  cover.className = 'cover';
  if (doc.cover) {
    const img = document.createElement('img');
    img.src = doc.cover;
    img.alt = '';
    img.loading = 'lazy';
    cover.append(img);
  } else {
    const blank = document.createElement('div');
    blank.className = 'cover-blank';
    blank.textContent = doc.title;
    cover.append(blank);
  }

  const title = document.createElement('span');
  title.className = 'book-title';
  title.textContent = doc.title;

  const author = document.createElement('span');
  author.className = 'book-author';
  author.textContent = doc.author || 'PDF document';

  const bar = document.createElement('span');
  bar.className = 'book-bar';
  const fill = document.createElement('i');
  fill.style.width = `${Math.round((doc.progress || 0) * 100)}%`;
  bar.append(fill);

  const meta = document.createElement('span');
  meta.className = 'book-meta';
  const pct = Math.round((doc.progress || 0) * 100);
  meta.textContent = pct >= 100 ? `Finished · ${doc.pages} pages` : `${doc.pages} pages · ${pct}% read`;

  open.append(cover, title, author, bar, meta);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'book-remove';
  remove.dataset.action = 'remove';
  remove.title = 'Remove from shelf';
  remove.textContent = '×';

  card.append(open, remove);
  return card;
}

function renderShelf() {
  const docs = [...state.docs].sort(
    (a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0) || b.addedAt - a.addedAt,
  );
  ui.empty.hidden = docs.length > 0;
  ui.shelf.replaceChildren(...docs.map(bookCard));
  const bytes = docs.reduce((sum, doc) => sum + (doc.bytes || 0), 0);
  ui.shelfCount.textContent = docs.length
    ? `${docs.length} ${docs.length === 1 ? 'book' : 'books'} · ${formatBytes(bytes)} in this browser`
    : 'Nothing shelved yet';
}

async function makeCover(pdf) {
  try {
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 360 / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    return canvas.toDataURL('image/jpeg', 0.7);
  } catch {
    return '';
  }
}

async function addFiles(fileList) {
  const files = [...fileList].filter(
    (file) => /\.pdf$/i.test(file.name) || file.type === 'application/pdf',
  );
  if (!files.length) {
    toast('That file is not a PDF.');
    return;
  }

  for (const file of files) {
    try {
      const bytes = await file.arrayBuffer();
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
      const metadata = await pdf.getMetadata().catch(() => ({}));
      const info = metadata?.info || {};

      const doc = {
        id: uid(),
        title: (info.Title || '').trim() || file.name.replace(/\.pdf$/i, ''),
        author: (info.Author || '').trim(),
        pages: pdf.numPages,
        bytes: file.size,
        addedAt: Date.now(),
        lastOpenedAt: 0,
        page: 1,
        offsetRatio: 0,
        progress: 0,
        bookmarks: [],
        cover: await makeCover(pdf),
      };

      await store.putFile(doc.id, bytes);
      await store.putDoc(doc);
      await pdf.destroy();
      state.docs.push(doc);
      toast(`Shelved “${doc.title}”`);
    } catch (error) {
      console.error(error);
      toast(`Could not read ${file.name} — it may be password protected.`);
    }
  }

  ui.fileInput.value = '';
  renderShelf();
}

async function removeBook(id) {
  const doc = state.docs.find((entry) => entry.id === id);
  if (!doc) return;
  if (!window.confirm(`Remove “${doc.title}” from this browser? The file is deleted from local storage.`)) return;
  await store.deleteDoc(id);
  state.docs = state.docs.filter((entry) => entry.id !== id);
  renderShelf();
  toast('Removed from shelf');
}

/* ---------- reader ---------- */

function layoutPages() {
  const padding = window.innerWidth < 780 ? 24 : 48;
  const available = ui.pages.clientWidth - padding;
  const base = Math.min(Math.max(available, 280), MAX_PAGE_W);
  ui.pages.style.setProperty('--page-w', `${Math.round(base * state.zoom)}px`);
}

function buildPages() {
  ui.pages.replaceChildren();
  state.pageEls = [];

  const fragment = document.createDocumentFragment();
  for (let index = 1; index <= state.pdf.numPages; index += 1) {
    const pageEl = document.createElement('div');
    pageEl.className = 'page';
    pageEl.dataset.page = String(index);
    pageEl.style.aspectRatio = `1 / ${state.ratio}`;
    fragment.append(pageEl);
    state.pageEls.push(pageEl);
  }
  ui.pages.append(fragment);

  state.observer?.disconnect();
  state.observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) enqueue(entry.target);
      }
    },
    { root: ui.pages, rootMargin: '1200px 0px' },
  );
  for (const pageEl of state.pageEls) state.observer.observe(pageEl);
}

function enqueue(pageEl) {
  if (!pageEl || pageEl.dataset.state) return;
  pageEl.dataset.state = 'queued';
  state.queue.push(pageEl);
  pump();
}

function pump() {
  while (state.rendering < 2 && state.queue.length) {
    const pageEl = state.queue.shift();
    delete pageEl.dataset.state;
    state.rendering += 1;
    renderPage(pageEl).finally(() => {
      state.rendering -= 1;
      pump();
    });
  }
}

async function renderPage(pageEl) {
  if (!state.pdf || pageEl.dataset.state === 'busy' || pageEl.dataset.state === 'ready') return;
  pageEl.dataset.state = 'busy';
  const token = state.token;
  const pageNumber = Number(pageEl.dataset.page);

  try {
    const page = await state.pdf.getPage(pageNumber);
    if (token !== state.token) return;

    const base = page.getViewport({ scale: 1 });
    const cssWidth = pageEl.clientWidth || 600;
    const viewport = page.getViewport({ scale: cssWidth / base.width });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
    canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
    canvas.style.width = '100%';
    canvas.style.height = 'auto';

    const context = canvas.getContext('2d', { alpha: false });
    await page.render({
      canvasContext: context,
      viewport,
      transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
    }).promise;

    if (token !== state.token) return;
    pageEl.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
    pageEl.replaceChildren(canvas);
    pageEl.dataset.state = 'ready';
  } catch (error) {
    if (token === state.token) console.error(error);
    delete pageEl.dataset.state;
  }
}

function goToPage(pageNumber, ratio = 0) {
  const index = Math.min(Math.max(pageNumber, 1), state.pageEls.length || 1) - 1;
  const pageEl = state.pageEls[index];
  if (!pageEl) return;
  ui.pages.scrollTop = pageEl.offsetTop + ratio * pageEl.offsetHeight;
  updatePosition();
}

function updatePosition() {
  if (!state.doc || !state.pageEls.length) return;

  const top = ui.pages.scrollTop;
  let index = 0;
  for (let i = 0; i < state.pageEls.length; i += 1) {
    if (state.pageEls[i].offsetTop <= top + 4) index = i;
    else break;
  }

  const pageEl = state.pageEls[index];
  const height = pageEl.offsetHeight || 1;
  const offset = Math.min(Math.max((top - pageEl.offsetTop) / height, 0), 1);
  const total = state.pageEls.length;
  const progress = Math.min(1, (index + offset) / total);

  state.page = index + 1;
  state.offsetRatio = offset;

  ui.hudPage.textContent = `${index + 1} / ${total}`;
  ui.hudPct.textContent = `${Math.round(progress * 100)}%`;
  ui.progressFill.style.width = `${(progress * 100).toFixed(2)}%`;

  state.doc.page = index + 1;
  state.doc.offsetRatio = offset;
  state.doc.progress = progress;
  scheduleSave();
}

function scheduleSave() {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(saveNow, 500);
}

function saveNow() {
  if (!state.doc) return;
  state.doc.lastOpenedAt = Date.now();
  store.putDoc(state.doc).catch(console.error);
}

async function destPage(dest) {
  try {
    let target = dest;
    if (typeof target === 'string') target = await state.pdf.getDestination(target);
    if (!Array.isArray(target)) return null;
    const ref = target[0];
    if (typeof ref === 'number') return ref + 1;
    return (await state.pdf.getPageIndex(ref)) + 1;
  } catch {
    return null;
  }
}

async function renderOutline() {
  ui.tocList.replaceChildren();
  if (!state.pdf) return;

  let outline = null;
  try {
    outline = await state.pdf.getOutline();
  } catch {
    outline = null;
  }

  if (!outline || !outline.length) {
    const empty = document.createElement('p');
    empty.className = 'panel-empty';
    empty.textContent = 'This PDF has no table of contents. Use bookmarks to keep your places.';
    ui.tocList.append(empty);
    return;
  }

  const token = state.token;
  const rows = [];
  const walk = async (items, depth) => {
    for (const item of items) {
      if (rows.length > 300) return;
      rows.push({ title: item.title || 'Untitled', page: await destPage(item.dest), depth });
      if (item.items?.length && depth < 2) await walk(item.items, depth + 1);
    }
  };
  await walk(outline, 0);
  if (token !== state.token) return;

  for (const row of rows) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'panel-row';
    button.style.paddingLeft = `${6 + row.depth * 14}px`;

    const label = document.createElement('span');
    label.textContent = row.title;
    button.append(label);

    if (row.page) {
      const number = document.createElement('span');
      number.className = 'num';
      number.textContent = String(row.page);
      button.append(number);
      button.addEventListener('click', () => {
        goToPage(row.page);
        if (window.innerWidth < 780) panelClose();
      });
    } else {
      button.disabled = true;
      button.style.color = 'var(--muted)';
    }

    ui.tocList.append(button);
  }
}

function renderBookmarks() {
  ui.marksList.replaceChildren();
  const marks = [...(state.doc?.bookmarks || [])].sort((a, b) => a.page - b.page);

  if (!marks.length) {
    const empty = document.createElement('p');
    empty.className = 'panel-empty';
    empty.textContent = 'No bookmarks yet. Press b while reading, or use Bookmark in the toolbar.';
    ui.marksList.append(empty);
    return;
  }

  for (const mark of marks) {
    const row = document.createElement('div');
    row.className = 'mark-row';

    const jump = document.createElement('button');
    jump.type = 'button';
    jump.className = 'mark-jump';
    jump.textContent = String(mark.page);
    jump.title = `Go to page ${mark.page}`;
    jump.addEventListener('click', () => {
      goToPage(mark.page);
      if (window.innerWidth < 780) panelClose();
    });

    const label = document.createElement('input');
    label.className = 'mark-label';
    label.value = mark.label;
    label.setAttribute('aria-label', 'Bookmark label');
    label.addEventListener('change', () => {
      mark.label = label.value.trim() || `Page ${mark.page}`;
      label.value = mark.label;
      store.putDoc(state.doc).catch(console.error);
    });

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'mark-del';
    remove.textContent = '×';
    remove.title = 'Remove bookmark';
    remove.addEventListener('click', () => {
      state.doc.bookmarks = state.doc.bookmarks.filter((entry) => entry.id !== mark.id);
      store.putDoc(state.doc).catch(console.error);
      renderBookmarks();
      toast(`Bookmark removed from page ${mark.page}`);
    });

    row.append(jump, label, remove);
    ui.marksList.append(row);
  }
}

function addBookmark() {
  if (!state.doc) return;
  const existing = state.doc.bookmarks.find((mark) => mark.page === state.page);

  if (existing) {
    state.doc.bookmarks = state.doc.bookmarks.filter((mark) => mark.id !== existing.id);
    toast(`Bookmark removed from page ${state.page}`);
  } else {
    state.doc.bookmarks.push({
      id: uid(),
      page: state.page,
      label: `Page ${state.page}`,
      at: Date.now(),
    });
    toast(`Bookmarked page ${state.page}`);
  }

  store.putDoc(state.doc).catch(console.error);
  renderBookmarks();
}

function panelOpen(tab = 'toc') {
  ui.panel.hidden = false;
  setTab(tab);
}

function panelClose() {
  ui.panel.hidden = true;
}

function setTab(tab) {
  for (const button of ui.tabs) button.classList.toggle('is-active', button.dataset.tab === tab);
  ui.tocList.hidden = tab !== 'toc';
  ui.marksList.hidden = tab !== 'marks';
}

function teardown() {
  if (state.doc) saveNow();
  state.token += 1;
  state.observer?.disconnect();
  state.observer = null;
  state.queue = [];
  if (state.pdf) state.pdf.destroy().catch(() => {});
  state.pdf = null;
  state.doc = null;
  state.pageEls = [];
  ui.pages.replaceChildren();
}

function closeBook() {
  if (!state.doc) return;
  teardown();
  ui.reader.hidden = true;
  ui.library.hidden = false;
  document.title = 'Paperleaf — a quiet PDF reader';
  renderShelf();
}

async function openBook(id) {
  const doc = state.docs.find((entry) => entry.id === id) || (await store.getDoc(id));
  if (!doc) return;

  const bytes = await store.getFile(id);
  if (!bytes) {
    toast('That file is missing from this browser’s storage.');
    return;
  }

  if (state.doc) teardown();

  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  } catch (error) {
    console.error(error);
    toast('Could not open that PDF.');
    return;
  }

  state.doc = doc;
  state.pdf = pdf;
  state.token += 1;
  state.zoom = Number(localStorage.getItem(ZOOM_KEY)) || 1;

  doc.lastOpenedAt = Date.now();
  store.putDoc(doc).catch(console.error);

  ui.library.hidden = true;
  ui.reader.hidden = false;
  ui.docTitle.textContent = doc.title;
  ui.docSub.textContent = [doc.author, `${doc.pages} pages`].filter(Boolean).join(' · ').toUpperCase();
  ui.zoomLabel.textContent = `${Math.round(state.zoom * 100)}%`;

  const firstPage = await pdf.getPage(1);
  const firstViewport = firstPage.getViewport({ scale: 1 });
  state.ratio = firstViewport.height / firstViewport.width;

  buildPages();
  layoutPages();
  renderOutline();
  renderBookmarks();
  panelClose();
  document.title = `${doc.title} — Paperleaf`;

  await nextFrame();
  goToPage(doc.page || 1, doc.offsetRatio || 0);
}

function setZoom(next) {
  const zoom = Math.min(2.5, Math.max(0.6, Math.round(next * 100) / 100));
  if (!state.doc || zoom === state.zoom) return;

  updatePosition();
  const { page, offsetRatio } = state;

  state.zoom = zoom;
  localStorage.setItem(ZOOM_KEY, String(zoom));
  ui.zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
  layoutPages();

  for (const pageEl of state.pageEls) {
    if (pageEl.dataset.state !== 'ready') continue;
    delete pageEl.dataset.state;
    pageEl.replaceChildren();
    pageEl.style.aspectRatio = `1 / ${state.ratio}`;
    const top = ui.pages.scrollTop - 800;
    const bottom = ui.pages.scrollTop + ui.pages.clientHeight + 800;
    if (pageEl.offsetTop + pageEl.offsetHeight > top && pageEl.offsetTop < bottom) enqueue(pageEl);
  }

  goToPage(page, offsetRatio);
}

function reflow() {
  if (!state.doc) return;
  updatePosition();
  const { page, offsetRatio } = state;
  layoutPages();
  for (const pageEl of state.pageEls) {
    if (pageEl.dataset.state !== 'ready') continue;
    delete pageEl.dataset.state;
    pageEl.replaceChildren();
    pageEl.style.aspectRatio = `1 / ${state.ratio}`;
  }
  for (const pageEl of [...state.pageEls].reverse()) {
    const top = ui.pages.scrollTop - 800;
    const bottom = ui.pages.scrollTop + ui.pages.clientHeight + 800;
    if (pageEl.offsetTop + pageEl.offsetHeight > top && pageEl.offsetTop < bottom) enqueue(pageEl);
  }
  goToPage(page, offsetRatio);
}

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  } catch {
    /* the browser declined; nothing to do */
  }
}

function scrollViewport(direction) {
  ui.pages.scrollBy({ top: direction * ui.pages.clientHeight * 0.9, behavior: 'smooth' });
}

/* ---------- events ---------- */

function wireEvents() {
  ui.addBtn.addEventListener('click', () => ui.fileInput.click());
  ui.fileInput.addEventListener('change', () => addFiles(ui.fileInput.files));

  for (const button of ui.nightButtons) {
    button.addEventListener('click', () => {
      night = !night;
      applyNight();
    });
  }

  ui.shelf.addEventListener('click', (event) => {
    const card = event.target.closest('.book');
    if (!card) return;
    if (event.target.closest('[data-action="remove"]')) {
      removeBook(card.dataset.id);
      return;
    }
    openBook(card.dataset.id);
  });

  ui.backBtn.addEventListener('click', closeBook);
  ui.markBtn.addEventListener('click', addBookmark);
  ui.tocBtn.addEventListener('click', () => {
    if (ui.panel.hidden) panelOpen('toc');
    else panelClose();
  });

  for (const tab of ui.tabs) {
    tab.addEventListener('click', () => setTab(tab.dataset.tab));
  }

  ui.zoomIn.addEventListener('click', () => setZoom(state.zoom + 0.1));
  ui.zoomOut.addEventListener('click', () => setZoom(state.zoom - 0.1));

  let scrollFrame = 0;
  ui.pages.addEventListener('scroll', () => {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      updatePosition();
    });
  }, { passive: true });

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(reflow, 200);
  });

  window.addEventListener('dragover', (event) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    document.body.classList.add('dragging');
  });
  window.addEventListener('dragleave', (event) => {
    if (event.relatedTarget) return;
    document.body.classList.remove('dragging');
  });
  window.addEventListener('drop', (event) => {
    if (!event.dataTransfer?.files?.length) return;
    event.preventDefault();
    document.body.classList.remove('dragging');
    if (state.doc) closeBook();
    addFiles(event.dataTransfer.files);
  });

  document.addEventListener('keydown', (event) => {
    const tag = event.target instanceof HTMLElement ? event.target.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (!state.doc) {
      if (event.key === 'o' || event.key === 'O') ui.fileInput.click();
      return;
    }

    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        if (!ui.panel.hidden) panelClose();
        else closeBook();
        break;
      case 'ArrowDown':
      case 'PageDown':
      case ' ':
        event.preventDefault();
        scrollViewport(1);
        break;
      case 'ArrowUp':
      case 'PageUp':
        event.preventDefault();
        scrollViewport(-1);
        break;
      case 'ArrowRight':
        event.preventDefault();
        goToPage(state.page + 1);
        break;
      case 'ArrowLeft':
        event.preventDefault();
        goToPage(state.page - 1);
        break;
      case 'b':
      case 'B':
        addBookmark();
        break;
      case 't':
      case 'T':
        if (ui.panel.hidden) panelOpen('toc');
        else panelClose();
        break;
      case 'f':
      case 'F':
        toggleFullscreen();
        break;
      case '+':
      case '=':
        setZoom(state.zoom + 0.1);
        break;
      case '-':
        setZoom(state.zoom - 0.1);
        break;
      default:
        break;
    }
  });

  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) saveNow();
  });
}

async function init() {
  applyNight();
  wireEvents();
  try {
    state.docs = await store.listDocs();
  } catch (error) {
    console.error(error);
    toast('This browser blocked local storage, so your shelf cannot be saved.');
    state.docs = [];
  }
  renderShelf();
  navigator.storage?.persist?.().catch(() => {});
}

init();
