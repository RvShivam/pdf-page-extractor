/**
 * popup.js — PDF Page Selector v1.1
 * Sections: Config|State · DOM · StateMachine · Init · Detection ·
 *           Encryption · Parsing · PageCards · DragDrop · Rotation ·
 *           Thumbnails · Presets · Batch · Extraction · Progress · Errors
 */
'use strict';

// ── 1. CONFIG & STATE ─────────────────────────────────────────
const CFG = { BATCH_SIZE: 10, DEBOUNCE_MS: 150, THUMB_SCALE: 0.18 };

let state = {
  pdfDoc: null, pdfBytes: null, totalPages: 0,
  pdfUrl: '', password: '', activeTabId: null,
  pageCards: [],      // { pageNum, rotation }[] — source of truth for order
  pdfJsDoc: null,     // PDF.js doc for thumbnails
  dragSrcIdx: null,
  presets: [],        // { name, pages }[]
  batchQueue: [],     // { url, pages, status, id }[]
  debounceTimer: null,
};

// ── 2. DOM REFS ───────────────────────────────────────────────
const el = {};
[
  'state-no-pdf','state-pdf-loaded','state-processing','state-error',
  'pdf-filename','pdf-page-count',
  'tab-extract','tab-batch','panel-extract','panel-batch',
  'encrypted-prompt','password-input','btn-unlock','password-error',
  'page-selection-area','page-input','page-input-help','page-input-error',
  'page-cards','page-cards-empty','page-count-label',
  'filename-input',
  'preset-name-input','btn-save-preset','preset-list',
  'btn-download',
  'batch-url-input','batch-pages-input','btn-add-to-batch',
  'batch-queue','btn-clear-batch','btn-process-batch',
  'progress-bar-track','progress-bar-fill','progress-label','processing-title',
  'error-message','btn-retry',
].forEach(id => { el[id] = document.getElementById(id); });

// ── 3. STATE MACHINE ──────────────────────────────────────────
const STATES = ['no-pdf','pdf-loaded','processing','error'];
function showState(name) {
  STATES.forEach(s => el[`state-${s}`].classList.toggle('hidden', s !== name));
}

// ── 4. INIT & EVENTS ──────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdf.worker.min.js');
  bindEvents();
  await loadPresets();
  await detectAndLoad();
});

function bindEvents() {
  el['page-input'].addEventListener('input', onPageInputChange);
  el['btn-download'].addEventListener('click', onDownloadClick);
  el['btn-retry'].addEventListener('click', onRetryClick);
  el['btn-unlock'].addEventListener('click', onUnlockClick);
  el['password-input'].addEventListener('keydown', e => { if (e.key==='Enter') onUnlockClick(); });
  el['tab-extract'].addEventListener('click', () => switchTab('extract'));
  el['tab-batch'].addEventListener('click',   () => switchTab('batch'));
  el['preset-name-input'].addEventListener('input', () => {
    el['btn-save-preset'].disabled = !el['preset-name-input'].value.trim() || !state.pageCards.length;
  });
  el['btn-save-preset'].addEventListener('click', onSavePreset);
  el['btn-add-to-batch'].addEventListener('click', onAddToBatch);
  el['btn-clear-batch'].addEventListener('click', onClearBatch);
  el['btn-process-batch'].addEventListener('click', onProcessBatch);
}

function switchTab(tab) {
  const isExtract = tab === 'extract';
  el['tab-extract'].classList.toggle('active', isExtract);
  el['tab-batch'].classList.toggle('active', !isExtract);
  el['panel-extract'].classList.toggle('hidden', !isExtract);
  el['panel-batch'].classList.toggle('hidden', isExtract);
}

// ── 5. PDF DETECTION (FR-1) ───────────────────────────────────
async function detectAndLoad() {
  showState('no-pdf');
  let tab;
  try { [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); }
  catch { return; }
  if (!tab?.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) return;

  state.pdfUrl = tab.url; state.activeTabId = tab.id;
  const url = tab.url.toLowerCase();
  const looksLikePdf = url.endsWith('.pdf') || url.includes('.pdf?') || url.includes('.pdf#') || url.includes('type=pdf');
  let isPdf = looksLikePdf;
  if (!isPdf) {
    try { const r = await sendToTab(tab.id,{type:'CHECK_PDF'}); isPdf = r?.isPDF===true; } catch { isPdf=false; }
  }
  if (!isPdf) return;

  showState('pdf-loaded');
  el['pdf-filename'].textContent = 'Loading…';
  el['page-selection-area'].classList.add('hidden');
  el['encrypted-prompt'].classList.add('hidden');
  await fetchAndLoad(tab.id);
}

async function fetchAndLoad(tabId) {
  let bytes;
  try { bytes = await fetchPdfBytes(tabId); }
  catch(err) { handleError('FETCH_FAILED', err.message); return; }
  state.pdfBytes = bytes;
  await tryLoadDocument(bytes, '');
}

/**
 * Fetch PDF bytes directly in the popup context.
 * The extension has host_permissions: <all_urls>, so cross-origin fetches work
 * here without needing the content script as a proxy — and without any message
 * size limit.
 */
async function fetchPdfBytes(tabId) {
  // Get the tab URL so we can fetch directly
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url || state.pdfUrl;
  if (!url) throw new Error('Could not determine PDF URL.');

  let res;
  try {
    res = await fetch(url, { credentials: 'include' });
  } catch (networkErr) {
    throw new Error(`Network error: ${networkErr.message}`);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);

  const buffer = await res.arrayBuffer();
  return new Uint8Array(buffer);
}

// ── 6. ENCRYPTION (FR-6b) ─────────────────────────────────────
async function tryLoadDocument(bytes, password) {
  try {
    const doc = await PDFLib.PDFDocument.load(bytes, password ? { password } : {});
    state.pdfDoc = doc; state.totalPages = doc.getPageCount(); state.password = password;
    state.pdfJsDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
    onDocumentReady();
  } catch(err) {
    const msg = (err.message||'').toLowerCase();
    if (msg.includes('encrypt') || msg.includes('password') || msg.includes('owner')) onEncryptedDocument();
    else handleError('CORRUPT_PDF', err.message);
  }
}

function onDocumentReady() {
  const raw = decodeURIComponent(state.pdfUrl.split('/').pop().split('?')[0]);
  el['pdf-filename'].textContent = el['pdf-filename'].title = raw || 'document.pdf';
  el['pdf-page-count'].textContent = `${state.totalPages} page${state.totalPages!==1?'s':''}`;
  el['encrypted-prompt'].classList.add('hidden');
  el['page-selection-area'].classList.remove('hidden');
  showState('pdf-loaded');
  el['page-input'].value = ''; renderPageCards([]);
  el['page-input'].focus();
}

function onEncryptedDocument() {
  el['pdf-filename'].textContent = 'Encrypted PDF'; el['pdf-page-count'].textContent = '— pages';
  el['encrypted-prompt'].classList.remove('hidden'); el['page-selection-area'].classList.add('hidden');
  el['password-error'].classList.add('hidden'); el['password-input'].value = '';
  showState('pdf-loaded'); setTimeout(() => el['password-input'].focus(), 50);
}

async function onUnlockClick() {
  const pw = el['password-input'].value;
  if (!pw.trim()) { setPasswordError('Please enter the PDF password.'); return; }
  el['btn-unlock'].disabled = true; el['btn-unlock'].textContent = 'Unlocking…';
  el['password-error'].classList.add('hidden');
  await tryLoadDocument(state.pdfBytes, pw);
  el['btn-unlock'].disabled = false; el['btn-unlock'].textContent = 'Unlock';
}

function setPasswordError(msg) {
  el['password-error'].textContent = msg; el['password-error'].classList.remove('hidden');
  el['password-input'].value = ''; el['password-input'].focus();
}

// ── 7. PAGE INPUT PARSING (FR-2) ──────────────────────────────
function parsePageInput(str, maxPage) {
  if (!str?.trim()) return { pages: [], error: null };
  const pageSet = new Set(); const errors = [];
  for (const part of str.split(',')) {
    const token = part.trim(); if (!token) continue;
    if (token.includes('-')) {
      const segs = token.split('-');
      if (segs.length !== 2) { errors.push(`Invalid range: "${token}"`); continue; }
      const a = parseInt(segs[0],10), b = parseInt(segs[1],10);
      if (isNaN(a)||isNaN(b)) { errors.push(`Not a number in range: "${token}"`); continue; }
      if (a>b) { errors.push(`Range start must be ≤ end: "${token}"`); continue; }
      if (a<1) { errors.push(`Page numbers start at 1 (got ${a})`); continue; }
      if (b>maxPage) { errors.push(`Page ${b} exceeds total pages (${maxPage})`); continue; }
      for (let i=a;i<=b;i++) pageSet.add(i);
    } else {
      const n = parseInt(token,10);
      if (isNaN(n)||String(n)!==token.replace(/\s/g,'')) { errors.push(`"${token}" is not a valid page number`); continue; }
      if (n<1) { errors.push(`Page numbers start at 1`); continue; }
      if (n>maxPage) { errors.push(`Page ${n} exceeds total pages (${maxPage})`); continue; }
      pageSet.add(n);
    }
  }
  if (errors.length) return { pages: [], error: errors[0] };
  return { pages: Array.from(pageSet).sort((a,b)=>a-b), error: null };
}

function onPageInputChange() {
  clearTimeout(state.debounceTimer);
  state.debounceTimer = setTimeout(() => {
    const { pages, error } = parsePageInput(el['page-input'].value, state.totalPages);
    if (error) {
      el['page-input'].classList.add('input-error');
      el['page-input-error'].textContent = error; el['page-input-error'].classList.remove('hidden');
      renderPageCards([]); state.pageCards = [];
    } else {
      el['page-input'].classList.remove('input-error');
      el['page-input-error'].classList.add('hidden');
      // Preserve existing rotations for unchanged pages
      const existing = new Map(state.pageCards.map(c=>[c.pageNum, c.rotation]));
      state.pageCards = pages.map(n => ({ pageNum: n, rotation: existing.get(n) ?? 0 }));
      renderPageCards(state.pageCards);
    }
    el['btn-download'].disabled = !state.pageCards.length;
    el['btn-save-preset'].disabled = !state.pageCards.length || !el['preset-name-input'].value.trim();
  }, CFG.DEBOUNCE_MS);
}

// ── 8. PAGE CARDS (FR-3 replacement + FR-7 drag + FR-8 rotate) ─
function renderPageCards(cards) {
  const container = el['page-cards'];
  const empty     = el['page-cards-empty'];
  const countLbl  = el['page-count-label'];
  container.innerHTML = '';

  if (!cards.length) {
    empty.classList.remove('hidden'); countLbl.classList.add('hidden'); return;
  }
  empty.classList.add('hidden');

  cards.forEach((card, idx) => {
    const div = document.createElement('div');
    div.className = 'page-card'; div.setAttribute('role','listitem');
    div.dataset.idx = idx; div.draggable = true;

    div.innerHTML = `
      <span class="card-drag-handle" title="Drag to reorder">⠿</span>
      <div class="card-thumb-wrap"><div class="card-thumb-loading"></div></div>
      <div class="card-info">
        <span class="card-page-num">Page ${card.pageNum}</span>
        <span class="card-rotation-badge">${card.rotation ? card.rotation+'°' : ''}</span>
      </div>
      <div class="card-actions">
        <button class="btn-rotate" data-dir="ccw" title="Rotate counter-clockwise" aria-label="Rotate CCW">↺</button>
        <button class="btn-rotate" data-dir="cw"  title="Rotate clockwise"         aria-label="Rotate CW">↻</button>
      </div>
      <button class="btn-card-remove" title="Remove page" aria-label="Remove page ${card.pageNum}">×</button>`;

    // Rotation
    div.querySelectorAll('.btn-rotate').forEach(btn => {
      btn.addEventListener('click', e => { e.stopPropagation(); rotatePage(idx, btn.dataset.dir); });
    });
    // Remove
    div.querySelector('.btn-card-remove').addEventListener('click', e => {
      e.stopPropagation(); removePage(idx);
    });
    // Drag events
    div.addEventListener('dragstart', () => onDragStart(idx, div));
    div.addEventListener('dragover',  e => onDragOver(e, idx, div));
    div.addEventListener('dragleave', () => div.classList.remove('drag-over'));
    div.addEventListener('drop',      e => onDrop(e, idx));
    div.addEventListener('dragend',   () => onDragEnd());

    container.appendChild(div);
    renderThumbnail(div.querySelector('.card-thumb-wrap'), card.pageNum, card.rotation);
  });

  countLbl.textContent = `${cards.length} page${cards.length!==1?'s':''} selected`;
  countLbl.classList.remove('hidden');
}

function removePage(idx) {
  state.pageCards.splice(idx, 1);
  // Keep input in sync
  el['page-input'].value = state.pageCards.map(c=>c.pageNum).join(', ');
  el['page-input'].classList.remove('input-error');
  el['page-input-error'].classList.add('hidden');
  renderPageCards(state.pageCards);
  el['btn-download'].disabled = !state.pageCards.length;
  el['btn-save-preset'].disabled = !state.pageCards.length || !el['preset-name-input'].value.trim();
}

// ── 9. DRAG-AND-DROP (FR-7) ───────────────────────────────────
function onDragStart(idx, div) {
  state.dragSrcIdx = idx; div.classList.add('dragging');
}
function onDragOver(e, idx, div) {
  e.preventDefault();
  document.querySelectorAll('.page-card').forEach(d => d.classList.remove('drag-over'));
  if (idx !== state.dragSrcIdx) div.classList.add('drag-over');
}
function onDrop(e, targetIdx) {
  e.preventDefault();
  if (state.dragSrcIdx === null || state.dragSrcIdx === targetIdx) return;
  const moved = state.pageCards.splice(state.dragSrcIdx, 1)[0];
  state.pageCards.splice(targetIdx, 0, moved);
  state.dragSrcIdx = null;
  renderPageCards(state.pageCards);
}
function onDragEnd() {
  state.dragSrcIdx = null;
  document.querySelectorAll('.page-card').forEach(d => {
    d.classList.remove('dragging','drag-over');
  });
}

// ── 10. ROTATION (FR-8) ───────────────────────────────────────
function rotatePage(idx, dir) {
  const card = state.pageCards[idx];
  card.rotation = ((card.rotation + (dir==='cw'?90:-90)) + 360) % 360;
  renderPageCards(state.pageCards);
}

// ── 11. THUMBNAILS (FR-8 preview) ─────────────────────────────
async function renderThumbnail(wrap, pageNum, rotation) {
  if (!state.pdfJsDoc) return;
  try {
    const page = await state.pdfJsDoc.getPage(pageNum);
    const vp   = page.getViewport({ scale: CFG.THUMB_SCALE });
    const canvas = document.createElement('canvas');
    canvas.className = 'card-thumb';
    canvas.width = vp.width; canvas.height = vp.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    // Apply rotation visually via CSS
    if (rotation) canvas.style.transform = `rotate(${rotation}deg)`;
    wrap.innerHTML = ''; wrap.appendChild(canvas);
  } catch { wrap.innerHTML = '<span style="font-size:10px;color:#aaa">—</span>'; }
}

// ── 12. PRESETS (FR-10) ───────────────────────────────────────
async function loadPresets() {
  return new Promise(resolve => {
    chrome.storage.local.get('presets', data => {
      state.presets = data.presets || [];
      renderPresetList(); resolve();
    });
  });
}
function persistPresets() {
  chrome.storage.local.set({ presets: state.presets });
}
function onSavePreset() {
  const name = el['preset-name-input'].value.trim();
  if (!name || !state.pageCards.length) return;
  const pages = state.pageCards.map(c=>c.pageNum).join(', ');
  // Overwrite if name exists
  const existing = state.presets.findIndex(p => p.name === name);
  if (existing >= 0) state.presets[existing].pages = pages;
  else state.presets.push({ name, pages });
  persistPresets(); renderPresetList();
  el['preset-name-input'].value = ''; el['btn-save-preset'].disabled = true;
}
function deletePreset(idx) {
  state.presets.splice(idx, 1); persistPresets(); renderPresetList();
}
function applyPreset(idx) {
  el['page-input'].value = state.presets[idx].pages;
  onPageInputChange();
}
function renderPresetList() {
  el['preset-list'].innerHTML = '';
  state.presets.forEach((p, i) => {
    const item = document.createElement('div');
    item.className = 'preset-item'; item.setAttribute('role','listitem');
    item.innerHTML = `
      <button class="btn-preset-load" title="Apply preset '${p.name}'">${p.name}</button>
      <button class="btn-preset-delete" title="Delete preset '${p.name}'" aria-label="Delete preset ${p.name}">×</button>`;
    item.querySelector('.btn-preset-load').addEventListener('click', () => applyPreset(i));
    item.querySelector('.btn-preset-delete').addEventListener('click', () => deletePreset(i));
    el['preset-list'].appendChild(item);
  });
}

// ── 13. BATCH PROCESSING (FR-9) ───────────────────────────────
function onAddToBatch() {
  const url   = el['batch-url-input'].value.trim();
  const pages = el['batch-pages-input'].value.trim();
  if (!url || !pages) return;
  state.batchQueue.push({ url, pages, status: 'pending', id: Date.now() });
  el['batch-url-input'].value = ''; el['batch-pages-input'].value = '';
  renderBatchQueue(); updateBatchButtons();
}
function onClearBatch() {
  state.batchQueue = []; renderBatchQueue(); updateBatchButtons();
}
function removeBatchItem(id) {
  state.batchQueue = state.batchQueue.filter(i => i.id !== id);
  renderBatchQueue(); updateBatchButtons();
}
function updateBatchButtons() {
  const has = state.batchQueue.length > 0;
  el['btn-clear-batch'].disabled = !has;
  el['btn-process-batch'].disabled = !has;
}
function renderBatchQueue() {
  el['batch-queue'].innerHTML = '';
  state.batchQueue.forEach(item => {
    const row = document.createElement('div');
    row.className = 'batch-item'; row.dataset.id = item.id;
    const shortUrl = item.url.replace(/^https?:\/\//,'').substring(0,35);
    row.innerHTML = `
      <span class="batch-item-url" title="${item.url}">${shortUrl}…</span>
      <span class="batch-item-pages">[${item.pages}]</span>
      <span class="batch-status ${item.status}">${item.status}</span>
      <button class="btn-batch-remove" title="Remove" aria-label="Remove from batch">×</button>`;
    row.querySelector('.btn-batch-remove').addEventListener('click', () => removeBatchItem(item.id));
    el['batch-queue'].appendChild(row);
  });
}
function setBatchItemStatus(id, status) {
  const item = state.batchQueue.find(i => i.id === id);
  if (item) { item.status = status; renderBatchQueue(); }
}

async function onProcessBatch() {
  el['btn-process-batch'].disabled = true;
  const files = {};
  let anyError = false;

  for (const item of state.batchQueue) {
    setBatchItemStatus(item.id, 'working');
    try {
      // Fetch bytes directly from popup (host_permissions cover this)
      const res  = await fetch(item.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf  = await res.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const doc  = await PDFLib.PDFDocument.load(bytes);
      const { pages, error } = parsePageInput(item.pages, doc.getPageCount());
      if (error) throw new Error(error);

      const out = await PDFLib.PDFDocument.create();
      for (let b=0;b<pages.length;b+=CFG.BATCH_SIZE) {
        const batch = pages.slice(b,b+CFG.BATCH_SIZE).map(p=>p-1);
        const copied = await out.copyPages(doc, batch);
        copied.forEach(p => out.addPage(p));
        await yieldToMain();
      }
      const pdfBytes = await out.save();
      const fname = item.url.split('/').pop().replace(/\.pdf$/i,'') || 'file';
      files[`${fname}_pages_${item.pages.replace(/\s+/g,'')}.pdf`] = pdfBytes;
      setBatchItemStatus(item.id, 'done');
    } catch(err) {
      setBatchItemStatus(item.id, 'error');
      console.error('[Batch] Error processing', item.url, err);
      anyError = true;
    }
  }

  if (Object.keys(files).length === 0) {
    el['btn-process-batch'].disabled = false; return;
  }

  // Build ZIP with fflate
  const zipped = fflate.zipSync(
    Object.fromEntries(Object.entries(files).map(([k,v]) => [k, [v, { level: 0 }]]))
  );
  const blob    = new Blob([zipped], { type: 'application/zip' });
  const blobUrl = URL.createObjectURL(blob);
  const ts      = new Date().toISOString().replace(/[:.]/g,'-').slice(0,19);
  await chrome.downloads.download({ url: blobUrl, filename: `pdf_batch_${ts}.zip`, saveAs: false });
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
  el['btn-process-batch'].disabled = false;
}

// ── 14. EXTRACTION ENGINE (FR-4 + FR-6c + FR-8 rotation) ──────
async function onDownloadClick() {
  if (!state.pageCards.length || !state.pdfDoc) return;
  await extractAndDownload(state.pageCards);
}

async function extractAndDownload(cards) {
  showState('processing'); updateProgress(0, cards.length, 'Preparing…');
  try {
    const output = await PDFLib.PDFDocument.create();
    let processed = 0;
    for (let b=0; b<cards.length; b+=CFG.BATCH_SIZE) {
      const batch = cards.slice(b, b+CFG.BATCH_SIZE);
      const indices = batch.map(c => c.pageNum - 1);
      const copied = await output.copyPages(state.pdfDoc, indices);
      copied.forEach((page, i) => {
        if (batch[i].rotation) page.setRotation(PDFLib.degrees(batch[i].rotation));
        output.addPage(page);
      });
      processed += batch.length;
      updateProgress(processed, cards.length, `Extracting page ${processed} of ${cards.length}…`);
      await yieldToMain();
    }
    updateProgress(cards.length, cards.length, 'Saving…');
    await yieldToMain();
    const pdfBytes = await output.save();
    const blob     = new Blob([pdfBytes], { type: 'application/pdf' });
    const blobUrl  = URL.createObjectURL(blob);
    await chrome.downloads.download({ url: blobUrl, filename: buildOutputFilename(), saveAs: false });
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    showState('pdf-loaded');
  } catch(err) { handleError('PROCESSING_FAILED', err.message); }
}

function buildOutputFilename() {
  const custom = el['filename-input'].value.trim().replace(/\.pdf$/i, '');
  if (custom) return `${sanitizeFilename(custom)}.pdf`;
  // Auto-generate from URL + selected pages + timestamp
  const raw   = decodeURIComponent(state.pdfUrl.split('/').pop().split('?')[0]);
  const base  = (raw || 'document').replace(/\.pdf$/i,'');
  const pages = state.pageCards.map(c=>c.pageNum).join('-');
  const ts    = new Date().toISOString().replace(/[:.]/g,'-').slice(0,19);
  return `${base}_pages_${pages}_${ts}.pdf`;
}

function sanitizeFilename(name) {
  // Strip characters illegal in common file systems
  return name.replace(/[/\\:*?"<>|]/g, '_').substring(0, 100);
}

// ── 15. PROGRESS (FR-5) ───────────────────────────────────────
function updateProgress(cur, total, label) {
  const pct = total > 0 ? Math.round((cur/total)*100) : 0;
  el['progress-bar-fill'].style.width = `${pct}%`;
  el['progress-bar-track'].setAttribute('aria-valuenow', pct);
  el['progress-label'].textContent = label;
}

// ── 16. ERRORS (FR-6) ─────────────────────────────────────────
const ERR = {
  FETCH_FAILED:      'Could not read the PDF. The file may be inaccessible or require authentication.',
  CORRUPT_PDF:       'This PDF appears to be damaged or in an unsupported format.',
  PROCESSING_FAILED: 'Something went wrong while extracting pages. Please try again.',
  DOWNLOAD_FAILED:   'The download could not be started. Please check your browser download settings.',
};
function handleError(type, detail) {
  console.error(`[PDF Page Selector] ${type}:`, detail);
  el['error-message'].textContent = ERR[type] || 'An unexpected error occurred.';
  showState('error');
}
function onRetryClick() { state.pdfDoc ? showState('pdf-loaded') : detectAndLoad(); }

// ── HELPERS ───────────────────────────────────────────────────

/**
 * Send a message to a tab's content script.
 * If the content script isn't injected yet ("Receiving end does not exist"),
 * inject it on-demand via scripting.executeScript and retry once.
 */
async function sendToTab(tabId, msg) {
  try {
    return await _sendMessage(tabId, msg);
  } catch (err) {
    // Content script not present — inject it and retry
    if (err.message && (
      err.message.includes('Receiving end does not exist') ||
      err.message.includes('Could not establish connection')
    )) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId },
          files: ['content/content.js'],
        });
        // Brief pause to let the script register its listener
        await new Promise(r => setTimeout(r, 100));
        return await _sendMessage(tabId, msg);
      } catch (injectErr) {
        // Injection failed (e.g. chrome:// pages) — rethrow original error
        throw err;
      }
    }
    throw err;
  }
}

function _sendMessage(tabId, msg) {
  return new Promise((res, rej) => {
    chrome.tabs.sendMessage(tabId, msg, r => {
      chrome.runtime.lastError
        ? rej(new Error(chrome.runtime.lastError.message))
        : res(r);
    });
  });
}

function yieldToMain() { return new Promise(r => setTimeout(r, 0)); }
