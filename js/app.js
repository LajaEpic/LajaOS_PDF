/**
 * PDF Ultra Splitter — App Controller
 * 100% Client-Side, Streaming Preview, Infinite-Scale Pagination
 */
(function () {
  'use strict';

  const engine = window.PdfSplitEngine;
  if (!engine) {
    console.error('[App] window.PdfSplitEngine is missing.');
    return;
  }

  const PAGES_BATCH_SIZE = 60;
  const RANGES_BATCH_SIZE = 24;

  /* =========================================================================
   * DOM Element References
   * ========================================================================= */
  const el = {
    // Navbar & In-Progress Modal
    brandLogoLink: document.getElementById('brandLogoLink'),
    inProgressTriggers: document.querySelectorAll('.nav-in-progress'),
    inProgressModal: document.getElementById('inProgressModal'),
    inProgressBackdrop: document.getElementById('inProgressBackdrop'),
    inProgressToolName: document.getElementById('inProgressToolName'),
    btnCloseInProgress: document.getElementById('btnCloseInProgress'),

    // Views
    viewLanding: document.getElementById('viewLanding'),
    viewWorkspace: document.getElementById('viewWorkspace'),
    viewResult: document.getElementById('viewResult'),

    // Landing & File Input
    btnSelectPdf: document.getElementById('btnSelectPdf'),
    pdfFileInput: document.getElementById('pdfFileInput'),
    dropOverlay: document.getElementById('dropOverlay'),

    // Workspace Left
    workspaceFileName: document.getElementById('workspaceFileName'),
    workspaceFileMeta: document.getElementById('workspaceFileMeta'),
    btnChangePdf: document.getElementById('btnChangePdf'),
    previewScroll: document.querySelector('.preview-scroll'),
    previewCanvas: document.getElementById('previewCanvas'),
    previewPagination: document.getElementById('previewPagination'),
    btnPrevBatch: document.getElementById('btnPrevBatch'),
    batchInfo: document.getElementById('batchInfo'),
    btnNextBatch: document.getElementById('btnNextBatch'),

    // Tabs & Panels
    splitTabs: document.querySelectorAll('.split-tab'),
    tabRange: document.getElementById('tabRange'),
    tabPages: document.getElementById('tabPages'),
    tabSize: document.getElementById('tabSize'),
    panelRange: document.getElementById('panelRange'),
    panelPages: document.getElementById('panelPages'),
    panelSize: document.getElementById('panelSize'),

    // Range Controls
    rangeModeBtns: document.querySelectorAll('.range-mode-btn'),
    btnModeCustom: document.getElementById('btnModeCustom'),
    btnModeFixed: document.getElementById('btnModeFixed'),
    btnModeSmart: document.getElementById('btnModeSmart'),
    subpanelCustom: document.getElementById('subpanelCustom'),
    subpanelFixed: document.getElementById('subpanelFixed'),
    subpanelSmart: document.getElementById('subpanelSmart'),
    rangesList: document.getElementById('rangesList'),
    btnAddRange: document.getElementById('btnAddRange'),
    chkMergeRanges: document.getElementById('chkMergeRanges'),
    inputFixedEvery: document.getElementById('inputFixedEvery'),
    fixedSummaryBox: document.getElementById('fixedSummaryBox'),

    // Pages Controls
    extractModeBtns: document.querySelectorAll('.extract-mode-btn'),
    btnExtractAll: document.getElementById('btnExtractAll'),
    btnExtractSelect: document.getElementById('btnExtractSelect'),
    extractSelectControls: document.getElementById('extractSelectControls'),
    inputPagesToExtract: document.getElementById('inputPagesToExtract'),
    btnSelectAllPages: document.getElementById('btnSelectAllPages'),
    btnClearSelectedPages: document.getElementById('btnClearSelectedPages'),
    chkMergeExtracted: document.getElementById('chkMergeExtracted'),
    pagesSummaryBox: document.getElementById('pagesSummaryBox'),

    // Size Controls
    inputMaxSize: document.getElementById('inputMaxSize'),
    selectSizeUnit: document.getElementById('selectSizeUnit'),
    sizeSummaryBox: document.getElementById('sizeSummaryBox'),

    // Split CTA
    btnSplitPdf: document.getElementById('btnSplitPdf'),

    // Progress Modal
    progressModal: document.getElementById('progressModal'),
    progressTitle: document.getElementById('progressTitle'),
    progressTrack: document.querySelector('.progress-track'),
    progressFill: document.getElementById('progressFill'),
    progressText: document.getElementById('progressText'),
    btnCancelSplit: document.getElementById('btnCancelSplit'),

    // Result View
    resultHeadline: document.getElementById('resultHeadline'),
    resultSummary: document.getElementById('resultSummary'),
    btnDownloadPrimary: document.getElementById('btnDownloadPrimary'),
    btnSaveToFolder: document.getElementById('btnSaveToFolder'),
    resultFilesList: document.getElementById('resultFilesList'),
    btnSplitAnother: document.getElementById('btnSplitAnother'),
    btnBackToEdit: document.getElementById('btnBackToEdit'),

    // Password Modal
    passwordModal: document.getElementById('passwordModal'),
    inputPdfPassword: document.getElementById('inputPdfPassword'),
    passwordError: document.getElementById('passwordError'),
    btnSubmitPassword: document.getElementById('btnSubmitPassword'),
    btnCancelPassword: document.getElementById('btnCancelPassword'),
  };

  /* =========================================================================
   * Application State
   * ========================================================================= */
  const state = {
    file: null,
    baseName: 'document',
    numPages: 0,
    session: null,

    activeTab: 'range',        // 'range' | 'pages' | 'size'
    rangeMode: 'custom',       // 'custom' | 'fixed' | 'smart'
    customRanges: [{ id: 1, from: 1, to: 1 }],
    nextRangeId: 2,
    fixedEvery: 1,

    extractMode: 'all',        // 'all' | 'select'
    selectedPages: new Set(),
    pagesExprError: null,

    maxSizeValue: 5,
    maxSizeUnit: 'MB',

    // Pagination state (0-based batch index)
    previewBatchIndex: 0,
    thumbObserver: null,

    // Active split job
    splitAbortController: null,
    isSplitting: false,

    // Generated outputs & ObjectURLs (tracked for strict revocation)
    resultOutputs: [],         // [{ name, blob, pageCount, size, url, oversized }]
    resultZip: null,           // { name, blob, size, count, url }

    // Pending password flow
    pendingFile: null,
    pendingSession: null,

    // Drag overlay depth counter
    dragDepth: 0,
  };

  const CHECK_SVG =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M3.5 8.5l3 3 6-6.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const TRASH_SVG =
    '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M3.5 4.5h9M6.2 4.5V3.2h3.6v1.3M5 4.5l.6 8h4.8l.6-8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  /* =========================================================================
   * View & Modal Helpers
   * ========================================================================= */
  function showView(viewName) {
    el.viewLanding.classList.toggle('hidden', viewName !== 'landing');
    el.viewWorkspace.classList.toggle('hidden', viewName !== 'workspace');
    el.viewResult.classList.toggle('hidden', viewName !== 'result');
  }

  function openInProgressModal(toolName) {
    el.inProgressToolName.textContent = toolName || 'Feature';
    el.inProgressModal.classList.remove('hidden');
  }

  function closeInProgressModal() {
    el.inProgressModal.classList.add('hidden');
  }

  function showProgressModal(title, percent, message) {
    el.progressTitle.textContent = title || 'Splitting PDF...';
    updateProgressModal(percent, message);
    el.progressModal.classList.remove('hidden');
  }

  function updateProgressModal(percent, message) {
    const pct = Math.max(0, Math.min(100, Math.round(percent || 0)));
    el.progressFill.style.width = `${pct}%`;
    if (el.progressTrack) {
      el.progressTrack.setAttribute('aria-valuenow', String(pct));
    }
    if (typeof message === 'string') {
      el.progressText.textContent = message;
    }
  }

  function hideProgressModal() {
    el.progressModal.classList.add('hidden');
  }

  function openPasswordModal(errorMessage) {
    el.inputPdfPassword.value = '';
    if (errorMessage) {
      el.passwordError.textContent = errorMessage;
      el.passwordError.classList.remove('hidden');
    } else {
      el.passwordError.textContent = '';
      el.passwordError.classList.add('hidden');
    }
    el.passwordModal.classList.remove('hidden');
    setTimeout(() => el.inputPdfPassword.focus(), 40);
  }

  function closePasswordModal() {
    el.passwordModal.classList.add('hidden');
    el.inputPdfPassword.value = '';
    el.passwordError.textContent = '';
    el.passwordError.classList.add('hidden');
  }

  /* =========================================================================
   * Memory Cleanup & Full State Reset
   * ========================================================================= */
  function disconnectThumbObserver() {
    if (state.thumbObserver) {
      state.thumbObserver.disconnect();
      state.thumbObserver = null;
    }
  }

  function revokeResultUrls() {
    for (const item of state.resultOutputs) {
      if (item && item.url) {
        try {
          URL.revokeObjectURL(item.url);
        } catch (_) {}
      }
    }
    state.resultOutputs = [];

    if (state.resultZip && state.resultZip.url) {
      try {
        URL.revokeObjectURL(state.resultZip.url);
      } catch (_) {}
    }
    state.resultZip = null;
    el.resultFilesList.innerHTML = '';
  }

  async function destroyPendingPasswordSession() {
    if (state.pendingSession) {
      try {
        await state.pendingSession.destroy();
      } catch (_) {}
      state.pendingSession = null;
    }
    state.pendingFile = null;
  }

  async function resetToLanding() {
    if (state.splitAbortController) {
      state.splitAbortController.abort();
      state.splitAbortController = null;
    }
    state.isSplitting = false;
    hideProgressModal();
    closePasswordModal();
    disconnectThumbObserver();
    revokeResultUrls();
    await destroyPendingPasswordSession();

    if (state.session) {
      const oldSession = state.session;
      state.session = null;
      await oldSession.destroy();
    }

    state.file = null;
    state.baseName = 'document';
    state.numPages = 0;
    state.customRanges = [{ id: 1, from: 1, to: 1 }];
    state.nextRangeId = 2;
    state.fixedEvery = 1;
    state.selectedPages = new Set();
    state.pagesExprError = null;
    state.previewBatchIndex = 0;
    state.activeTab = 'range';
    state.rangeMode = 'custom';
    state.extractMode = 'all';

    el.pdfFileInput.value = '';
    el.previewCanvas.innerHTML = '';
    el.previewPagination.classList.add('hidden');
    el.rangesList.innerHTML = '';
    el.inputPagesToExtract.value = '';
    el.chkMergeRanges.checked = false;
    el.chkMergeExtracted.checked = false;
    el.inputFixedEvery.value = '1';
    el.inputMaxSize.value = '5';
    el.selectSizeUnit.value = 'MB';
    state.maxSizeValue = 5;
    state.maxSizeUnit = 'MB';

    syncTabUI();
    syncRangeModeUI();
    syncExtractModeUI();
    showView('landing');
  }

  /* =========================================================================
   * Opening a PDF File (Streaming Range Transport)
   * ========================================================================= */
  function isPdfFile(file) {
    if (!file) return false;
    if (file.type === 'application/pdf') return true;
    return /\.pdf$/i.test(file.name || '');
  }

  async function handleFileSelected(file) {
    if (!file) return;
    if (!isPdfFile(file)) {
      alert('Please select a valid PDF file (.pdf).');
      return;
    }

    await destroyPendingPasswordSession();
    const session = new engine.PdfPreviewSession(file);

    try {
      const info = await session.open();
      await activateSession(file, session, info);
    } catch (err) {
      if (err && (err.code === 'NEED_PASSWORD' || err.code === 'INCORRECT_PASSWORD')) {
        state.pendingFile = file;
        state.pendingSession = session;
        openPasswordModal(
          err.code === 'INCORRECT_PASSWORD' ? 'Incorrect password. Please try again.' : ''
        );
        return;
      }

      try {
        await session.destroy();
      } catch (_) {}
      alert(`Could not open PDF: ${(err && err.message) || 'Unknown error.'}`);
    } finally {
      el.pdfFileInput.value = '';
    }
  }

  async function handlePasswordSubmit() {
    if (!state.pendingSession || !state.pendingFile) {
      closePasswordModal();
      return;
    }
    const password = el.inputPdfPassword.value;
    if (!password) {
      el.passwordError.textContent = 'Please enter a password.';
      el.passwordError.classList.remove('hidden');
      el.inputPdfPassword.focus();
      return;
    }

    el.btnSubmitPassword.disabled = true;
    try {
      const info = await state.pendingSession.open(password);
      const file = state.pendingFile;
      const session = state.pendingSession;
      state.pendingFile = null;
      state.pendingSession = null;
      closePasswordModal();
      await activateSession(file, session, info);
    } catch (err) {
      if (err && err.code === 'INCORRECT_PASSWORD') {
        el.passwordError.textContent = 'Incorrect password. Please try again.';
        el.passwordError.classList.remove('hidden');
        el.inputPdfPassword.select();
        return;
      }
      await destroyPendingPasswordSession();
      closePasswordModal();
      alert(`Could not unlock PDF: ${(err && err.message) || 'Unknown error.'}`);
    } finally {
      el.btnSubmitPassword.disabled = false;
    }
  }

  async function activateSession(file, session, info) {
    // Cleanup previous active document if user chose "Select another PDF"
    disconnectThumbObserver();
    revokeResultUrls();
    if (state.session) {
      const prev = state.session;
      state.session = null;
      await prev.destroy();
    }

    state.file = file;
    state.baseName = engine.sanitizeBaseName(file.name);
    state.session = session;
    state.numPages = info.numPages;

    // Reset split options sensibly for the newly opened PDF
    state.activeTab = 'range';
    state.rangeMode = 'custom';
    state.customRanges = [{ id: 1, from: 1, to: state.numPages }];
    state.nextRangeId = 2;
    state.fixedEvery = 1;
    state.extractMode = 'all';
    state.selectedPages = new Set();
    state.pagesExprError = null;
    state.previewBatchIndex = 0;

    el.chkMergeRanges.checked = false;
    el.chkMergeExtracted.checked = false;
    el.inputFixedEvery.value = '1';
    el.inputFixedEvery.max = String(state.numPages);
    el.inputPagesToExtract.value = '';

    // Header metadata
    const pageWord = state.numPages === 1 ? 'page' : 'pages';
    el.workspaceFileName.textContent = file.name;
    el.workspaceFileName.title = file.name;
    el.workspaceFileMeta.textContent =
      `${state.numPages} ${pageWord} • ${engine.formatBytes(file.size)}` +
      (session.hasPassword ? ' • Encrypted' : '');

    syncTabUI();
    syncRangeModeUI();
    syncExtractModeUI();
    renderCustomRangesSidebar();
    updateFixedSummary();
    updatePagesSummary();
    updateSizeSummary();
    updateSplitCtaState();

    showView('workspace');
    renderPreview();
  }

  /* =========================================================================
   * UI State Synchronization
   * ========================================================================= */
  function syncTabUI() {
    el.splitTabs.forEach((btn) => {
      const isActive = btn.dataset.tab === state.activeTab;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });
    el.panelRange.classList.toggle('hidden', state.activeTab !== 'range');
    el.panelPages.classList.toggle('hidden', state.activeTab !== 'pages');
    el.panelSize.classList.toggle('hidden', state.activeTab !== 'size');
  }

  function syncRangeModeUI() {
    el.rangeModeBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.mode === state.rangeMode);
    });
    el.subpanelCustom.classList.toggle('hidden', state.rangeMode !== 'custom');
    el.subpanelFixed.classList.toggle('hidden', state.rangeMode !== 'fixed');
    el.subpanelSmart.classList.toggle('hidden', state.rangeMode !== 'smart');
  }

  function syncExtractModeUI() {
    el.extractModeBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.extract === state.extractMode);
    });
    el.extractSelectControls.classList.toggle('hidden', state.extractMode !== 'select');
  }

  function getMaxBytesTarget() {
    const val = parseFloat(state.maxSizeValue);
    if (!Number.isFinite(val) || val <= 0) return 0;
    const mult = state.maxSizeUnit === 'KB' ? 1024 : 1024 * 1024;
    return Math.floor(val * mult);
  }

  function validateCustomRanges() {
    if (!state.numPages) return 'No PDF loaded.';
    if (state.customRanges.length === 0) return 'Add at least one page range.';
    for (let i = 0; i < state.customRanges.length; i++) {
      const r = state.customRanges[i];
      if (!Number.isInteger(r.from) || !Number.isInteger(r.to)) {
        return `Range ${i + 1} has invalid page numbers.`;
      }
      if (r.from < 1 || r.to < 1 || r.from > state.numPages || r.to > state.numPages) {
        return `Range ${i + 1} must be between 1 and ${state.numPages}.`;
      }
      if (r.from > r.to) {
        return `Range ${i + 1} start page cannot exceed end page.`;
      }
    }
    return null;
  }

  function updateSplitCtaState() {
    if (!state.file || state.numPages === 0) {
      el.btnSplitPdf.disabled = true;
      return;
    }

    let disabled = false;
    if (state.activeTab === 'range') {
      if (state.rangeMode === 'smart') {
        disabled = true;
      } else if (state.rangeMode === 'custom') {
        disabled = Boolean(validateCustomRanges());
      } else if (state.rangeMode === 'fixed') {
        disabled = !Number.isInteger(state.fixedEvery) || state.fixedEvery < 1;
      }
    } else if (state.activeTab === 'pages') {
      if (state.extractMode === 'select') {
        disabled = Boolean(state.pagesExprError) || state.selectedPages.size === 0;
      }
    } else if (state.activeTab === 'size') {
      disabled = getMaxBytesTarget() < 10 * 1024;
    }

    el.btnSplitPdf.disabled = disabled;
  }

  /* =========================================================================
   * Sidebar Renderers & Summary Boxes
   * ========================================================================= */
  function renderCustomRangesSidebar() {
    el.rangesList.innerHTML = '';
    const canDelete = state.customRanges.length > 1;

    state.customRanges.forEach((range, idx) => {
      const row = document.createElement('div');
      row.className = 'range-row';
      row.dataset.rangeId = String(range.id);

      const header = document.createElement('div');
      header.className = 'range-row-header';

      const title = document.createElement('span');
      title.className = 'range-row-title';
      title.textContent = `Range ${idx + 1}`;
      header.appendChild(title);

      if (canDelete) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'range-delete-btn';
        delBtn.title = `Remove Range ${idx + 1}`;
        delBtn.setAttribute('aria-label', `Remove Range ${idx + 1}`);
        delBtn.innerHTML = TRASH_SVG;
        delBtn.addEventListener('click', () => {
          state.customRanges = state.customRanges.filter((item) => item.id !== range.id);
          const totalBatches = Math.max(1, Math.ceil(state.customRanges.length / RANGES_BATCH_SIZE));
          if (state.previewBatchIndex >= totalBatches) {
            state.previewBatchIndex = totalBatches - 1;
          }
          renderCustomRangesSidebar();
          updateSplitCtaState();
          renderPreview();
        });
        header.appendChild(delBtn);
      }

      const inputs = document.createElement('div');
      inputs.className = 'range-inputs';

      const fromWrap = document.createElement('div');
      fromWrap.className = 'range-input-wrap';
      const fromLabel = document.createElement('label');
      fromLabel.textContent = 'from page';
      const fromInput = document.createElement('input');
      fromInput.type = 'number';
      fromInput.min = '1';
      fromInput.max = String(state.numPages || 1);
      fromInput.value = String(range.from);
      fromInput.inputMode = 'numeric';
      fromInput.setAttribute('aria-label', `Range ${idx + 1} from page`);
      fromWrap.append(fromLabel, fromInput);

      const toWrap = document.createElement('div');
      toWrap.className = 'range-input-wrap';
      const toLabel = document.createElement('label');
      toLabel.textContent = 'to';
      const toInput = document.createElement('input');
      toInput.type = 'number';
      toInput.min = '1';
      toInput.max = String(state.numPages || 1);
      toInput.value = String(range.to);
      toInput.inputMode = 'numeric';
      toInput.setAttribute('aria-label', `Range ${idx + 1} to page`);
      toWrap.append(toLabel, toInput);

      const handleLiveEdit = () => {
        const f = parseInt(fromInput.value, 10);
        const t = parseInt(toInput.value, 10);
        range.from = f;
        range.to = t;
        updateSplitCtaState();
        updateSingleCustomRangePreview(idx, range);
      };

      const handleClampOnBlur = () => {
        let f = parseInt(fromInput.value, 10);
        let t = parseInt(toInput.value, 10);
        if (!Number.isFinite(f)) f = 1;
        if (!Number.isFinite(t)) t = state.numPages || 1;
        f = Math.max(1, Math.min(state.numPages || 1, f));
        t = Math.max(1, Math.min(state.numPages || 1, t));
        range.from = f;
        range.to = t;
        fromInput.value = String(f);
        toInput.value = String(t);
        updateSplitCtaState();
        updateSingleCustomRangePreview(idx, range);
      };

      fromInput.addEventListener('input', handleLiveEdit);
      toInput.addEventListener('input', handleLiveEdit);
      fromInput.addEventListener('blur', handleClampOnBlur);
      toInput.addEventListener('blur', handleClampOnBlur);

      inputs.append(fromWrap, toWrap);
      row.append(header, inputs);
      el.rangesList.appendChild(row);
    });
  }

  function updateFixedSummary() {
    if (!state.numPages) return;
    const step = Math.max(1, parseInt(el.inputFixedEvery.value, 10) || 1);
    const ranges = engine.computeFixedRanges(state.numPages, step);
    const fileWord = ranges.length === 1 ? 'PDF file' : 'PDF files';
    const pageWord = step === 1 ? 'page' : 'pages';
    el.fixedSummaryBox.innerHTML =
      `This PDF will be split into <strong>${ranges.length} ${fileWord}</strong> of up to <strong>${step} ${pageWord}</strong> each.`;
  }

  function updatePagesSummary() {
    if (!state.numPages) return;
    if (state.extractMode === 'all') {
      const fileWord = state.numPages === 1 ? 'PDF file' : 'PDF files';
      el.pagesSummaryBox.innerHTML =
        `Every page (<strong>1–${state.numPages}</strong>) will be saved as an independent file (<strong>${state.numPages} ${fileWord}</strong>).`;
      return;
    }

    if (state.pagesExprError) {
      el.pagesSummaryBox.innerHTML = `<span style="color: var(--danger);">${escapeHtml(state.pagesExprError)}</span>`;
      return;
    }

    const count = state.selectedPages.size;
    if (count === 0) {
      el.pagesSummaryBox.innerHTML =
        'Click pages on the left preview or type a page expression above (e.g. <strong>1-5, 8, 11-20</strong>).';
      return;
    }

    const merge = el.chkMergeExtracted.checked;
    const pageWord = count === 1 ? 'page' : 'pages';
    if (merge) {
      el.pagesSummaryBox.innerHTML =
        `<strong>${count} selected ${pageWord}</strong> will be merged into <strong>1 PDF file</strong>.`;
    } else {
      el.pagesSummaryBox.innerHTML =
        `<strong>${count} selected ${pageWord}</strong> will be extracted into <strong>${count} separate PDF ${count === 1 ? 'file' : 'files'}</strong>.`;
    }
  }

  function updateSizeSummary() {
    if (!state.file || !state.numPages) return;
    const maxBytes = getMaxBytesTarget();
    if (maxBytes < 10 * 1024) {
      el.sizeSummaryBox.innerHTML =
        '<span style="color: var(--danger);">Minimum target size is <strong>10 KB</strong>.</span>';
      return;
    }
    const avgPerPage = state.file.size / Math.max(1, state.numPages);
    const estChunks = Math.max(1, Math.ceil(state.file.size / maxBytes));
    const chunkWord = estChunks === 1 ? 'file' : 'files';
    el.sizeSummaryBox.innerHTML =
      `Target max: <strong>${engine.formatBytes(maxBytes)}</strong> per file (avg ~${engine.formatBytes(avgPerPage)}/page). ` +
      `Estimated output: <strong>~${estChunks} ${chunkWord}</strong>.`;
  }

  /* =========================================================================
   * Lazy Thumbnail Observer & Card Factory
   * ========================================================================= */
  function createThumbObserver() {
    disconnectThumbObserver();
    if (typeof IntersectionObserver !== 'function') {
      return null;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const card = entry.target;
          observer.unobserve(card);
          loadCardThumbnail(card);
        }
      },
      {
        root: el.previewScroll || null,
        rootMargin: '220px 0px',
        threshold: 0.01,
      }
    );

    state.thumbObserver = observer;
    return observer;
  }

  function applyThumbToCard(card, entry) {
    if (!card || !card.isConnected || !entry || !entry.url) return;
    const media = card.querySelector('.thumb-media');
    if (!media) return;

    const existingImg = media.querySelector('img.thumb-img');
    if (existingImg && existingImg.getAttribute('src') === entry.url) return;

    const img = document.createElement('img');
    img.className = 'thumb-img';
    img.alt = `Page ${entry.pageNum}`;
    img.src = entry.url;
    img.decoding = 'async';
    media.innerHTML = '';
    media.appendChild(img);
  }

  function loadCardThumbnail(card) {
    if (!state.session || !card || !card.isConnected) return;
    const pageNum = parseInt(card.dataset.page, 10);
    if (!Number.isFinite(pageNum) || pageNum < 1 || pageNum > state.numPages) return;

    const cached = state.session.getCachedThumbnail(pageNum);
    if (cached) {
      applyThumbToCard(card, cached);
      return;
    }

    state.session.requestThumbnail(pageNum).then((entry) => {
      if (!entry) return;
      applyThumbToCard(card, entry);
    });
  }

  function createPageThumbCard(pageNum, options = {}) {
    const { selectable = false, selected = false } = options;
    const card = document.createElement('div');
    card.className = 'page-thumb-card' + (selected ? ' is-selected' : '');
    card.dataset.page = String(pageNum);

    if (selectable) {
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('aria-pressed', String(selected));
      card.setAttribute('aria-label', `Page ${pageNum}`);
      if (selected) {
        const check = document.createElement('span');
        check.className = 'thumb-check';
        check.setAttribute('aria-hidden', 'true');
        check.innerHTML = CHECK_SVG;
        card.appendChild(check);
      }
    }

    const media = document.createElement('div');
    media.className = 'thumb-media';

    const cached = state.session ? state.session.getCachedThumbnail(pageNum) : null;
    if (cached) {
      const img = document.createElement('img');
      img.className = 'thumb-img';
      img.alt = `Page ${pageNum}`;
      img.src = cached.url;
      img.decoding = 'async';
      media.appendChild(img);
    } else {
      const ph = document.createElement('div');
      ph.className = 'thumb-placeholder';
      media.appendChild(ph);
    }

    const label = document.createElement('span');
    label.className = 'thumb-page-num';
    label.textContent = String(pageNum);

    card.append(media, label);

    if (selectable) {
      const toggle = () => togglePageSelection(pageNum, card);
      card.addEventListener('click', toggle);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle();
        }
      });
    }

    return card;
  }

  function setCardSelectionVisual(card, isSelected) {
    card.classList.toggle('is-selected', isSelected);
    card.setAttribute('aria-pressed', String(isSelected));
    const existingCheck = card.querySelector('.thumb-check');
    if (isSelected && !existingCheck) {
      const check = document.createElement('span');
      check.className = 'thumb-check';
      check.setAttribute('aria-hidden', 'true');
      check.innerHTML = CHECK_SVG;
      card.prepend(check);
    } else if (!isSelected && existingCheck) {
      existingCheck.remove();
    }
  }

  function togglePageSelection(pageNum, card) {
    if (state.extractMode !== 'select') return;
    const willSelect = !state.selectedPages.has(pageNum);
    if (willSelect) {
      state.selectedPages.add(pageNum);
    } else {
      state.selectedPages.delete(pageNum);
    }
    state.pagesExprError = null;
    setCardSelectionVisual(card, willSelect);

    el.inputPagesToExtract.value = engine.compressPagesToExpression(Array.from(state.selectedPages));
    updatePagesSummary();
    updateSplitCtaState();
  }

  /* =========================================================================
   * Preview Area Renderers (Range / Fixed / Smart / Pages / Size)
   * ========================================================================= */
  function buildRangeGroupElement(labelText, from, to, indexAttr) {
    const wrap = document.createElement('div');
    wrap.className = 'range-group-wrap';
    if (indexAttr !== undefined) {
      wrap.dataset.rangeIndex = String(indexAttr);
    }

    const title = document.createElement('h3');
    title.className = 'range-group-title';
    title.textContent = labelText;

    const card = document.createElement('div');
    card.className = 'range-group-card';

    const pagesRow = document.createElement('div');
    pagesRow.className = 'range-group-pages';

    const valid =
      Number.isInteger(from) &&
      Number.isInteger(to) &&
      from >= 1 &&
      to >= 1 &&
      from <= state.numPages &&
      to <= state.numPages &&
      from <= to;

    if (!valid) {
      const warn = document.createElement('div');
      warn.style.cssText = 'padding: 28px 18px; color: var(--danger); font-size: 13.5px; text-align: center; max-width: 240px;';
      warn.textContent = `Enter a valid range between 1 and ${state.numPages} (start ≤ end).`;
      pagesRow.appendChild(warn);
    } else if (from === to) {
      pagesRow.appendChild(createPageThumbCard(from));
    } else {
      pagesRow.appendChild(createPageThumbCard(from));
      const ellipsis = document.createElement('span');
      ellipsis.className = 'range-ellipsis';
      ellipsis.setAttribute('aria-hidden', 'true');
      ellipsis.innerHTML = '&bull;&bull;&bull;';
      pagesRow.appendChild(ellipsis);
      pagesRow.appendChild(createPageThumbCard(to));
    }

    card.appendChild(pagesRow);
    wrap.append(title, card);
    return wrap;
  }

  function updateSingleCustomRangePreview(rangeIdx, range) {
    if (state.activeTab !== 'range' || state.rangeMode !== 'custom') return;
    const existing = el.previewCanvas.querySelector(`.range-group-wrap[data-range-index="${rangeIdx}"]`);
    if (!existing) return;

    const updated = buildRangeGroupElement(`Range ${rangeIdx + 1}`, range.from, range.to, rangeIdx);
    existing.replaceWith(updated);

    const cards = updated.querySelectorAll('.page-thumb-card');
    cards.forEach((c) => {
      if (state.thumbObserver) {
        state.thumbObserver.observe(c);
      } else {
        loadCardThumbnail(c);
      }
    });
  }

  function renderPagination(currentBatch, totalBatches, labelText) {
    if (totalBatches <= 1) {
      el.previewPagination.classList.add('hidden');
      return;
    }
    el.previewPagination.classList.remove('hidden');
    el.batchInfo.textContent = labelText || `Batch ${currentBatch + 1} of ${totalBatches}`;
    el.btnPrevBatch.disabled = currentBatch <= 0;
    el.btnNextBatch.disabled = currentBatch >= totalBatches - 1;
  }

  function renderPreview() {
    if (!state.session || !state.numPages) return;

    disconnectThumbObserver();
    state.session.cancelPending();
    el.previewCanvas.innerHTML = '';

    const observer = createThumbObserver();

    if (state.activeTab === 'range') {
      if (state.rangeMode === 'smart') {
        el.previewPagination.classList.add('hidden');
        el.previewCanvas.innerHTML =
          '<div class="size-preview-card">' +
          '  <div class="modal-pill-row"><span class="status-pill-warn">In Progress</span></div>' +
          '  <h3>Smart Auto-Split</h3>' +
          '  <p>Automatic chapter, bookmark, and blank-page detection is coming soon. Switch to <strong>Custom</strong> or <strong>Fixed</strong> mode to split this PDF right now.</p>' +
          '</div>';
        return;
      }

      const ranges =
        state.rangeMode === 'custom'
          ? state.customRanges
          : engine.computeFixedRanges(state.numPages, Math.max(1, state.fixedEvery || 1));

      const totalBatches = Math.max(1, Math.ceil(ranges.length / RANGES_BATCH_SIZE));
      if (state.previewBatchIndex >= totalBatches) state.previewBatchIndex = totalBatches - 1;
      const startIdx = state.previewBatchIndex * RANGES_BATCH_SIZE;
      const slice = ranges.slice(startIdx, startIdx + RANGES_BATCH_SIZE);

      const frag = document.createDocumentFragment();
      slice.forEach((r, offset) => {
        const globalIdx = startIdx + offset;
        frag.appendChild(buildRangeGroupElement(`Range ${globalIdx + 1}`, r.from, r.to, globalIdx));
      });
      el.previewCanvas.appendChild(frag);

      el.previewCanvas.querySelectorAll('.page-thumb-card').forEach((card) => {
        if (observer) observer.observe(card);
        else loadCardThumbnail(card);
      });

      const rangeEnd = Math.min(ranges.length, startIdx + slice.length);
      renderPagination(
        state.previewBatchIndex,
        totalBatches,
        `Ranges ${startIdx + 1}–${rangeEnd} of ${ranges.length}`
      );
      return;
    }

    if (state.activeTab === 'pages') {
      const totalBatches = Math.max(1, Math.ceil(state.numPages / PAGES_BATCH_SIZE));
      if (state.previewBatchIndex >= totalBatches) state.previewBatchIndex = totalBatches - 1;

      const startPage = state.previewBatchIndex * PAGES_BATCH_SIZE + 1;
      const endPage = Math.min(state.numPages, startPage + PAGES_BATCH_SIZE - 1);
      const selectable = state.extractMode === 'select';

      const grid = document.createElement('div');
      grid.className = 'pages-grid';

      const frag = document.createDocumentFragment();
      for (let p = startPage; p <= endPage; p++) {
        const isSelected = selectable ? state.selectedPages.has(p) : true;
        frag.appendChild(createPageThumbCard(p, { selectable, selected: isSelected }));
      }
      grid.appendChild(frag);
      el.previewCanvas.appendChild(grid);

      grid.querySelectorAll('.page-thumb-card').forEach((card) => {
        if (observer) observer.observe(card);
        else loadCardThumbnail(card);
      });

      renderPagination(
        state.previewBatchIndex,
        totalBatches,
        `Pages ${startPage}–${endPage} of ${state.numPages} (${state.previewBatchIndex + 1}/${totalBatches})`
      );
      return;
    }

    if (state.activeTab === 'size') {
      el.previewPagination.classList.add('hidden');
      const maxBytes = getMaxBytesTarget();
      const avgPerPage = state.file.size / Math.max(1, state.numPages);
      const estChunks = maxBytes >= 10 * 1024 ? Math.max(1, Math.ceil(state.file.size / maxBytes)) : '—';
      const estPagesPerChunk =
        maxBytes >= 10 * 1024 ? Math.max(1, Math.floor(maxBytes / Math.max(1, avgPerPage))) : '—';

      const card = document.createElement('div');
      card.className = 'size-preview-card';
      card.innerHTML =
        '<h3>Split by Maximum File Size</h3>' +
        '<p>Pages are packed sequentially into PDF chunks without re-encoding so visual quality stays 100% lossless.</p>' +
        '<div class="size-stats-grid">' +
        `  <div class="size-stat"><div class="size-stat-label">Original Size</div><div class="size-stat-value">${engine.formatBytes(state.file.size)}</div></div>` +
        `  <div class="size-stat"><div class="size-stat-label">Total Pages</div><div class="size-stat-value">${state.numPages}</div></div>` +
        `  <div class="size-stat"><div class="size-stat-label">Avg / Page</div><div class="size-stat-value">${engine.formatBytes(avgPerPage)}</div></div>` +
        `  <div class="size-stat"><div class="size-stat-label">Target Limit</div><div class="size-stat-value">${maxBytes >= 10 * 1024 ? engine.formatBytes(maxBytes) : 'Invalid'}</div></div>` +
        `  <div class="size-stat"><div class="size-stat-label">Est. Chunks</div><div class="size-stat-value">~${estChunks}</div></div>` +
        `  <div class="size-stat"><div class="size-stat-label">Est. Pages/Chunk</div><div class="size-stat-value">~${estPagesPerChunk}</div></div>` +
        '</div>';
      el.previewCanvas.appendChild(card);
    }
  }

  /* =========================================================================
   * Splitting Execution & Result Display
   * ========================================================================= */
  async function executeSplit() {
    if (!state.file || state.isSplitting) return;

    const controller = new AbortController();
    state.splitAbortController = controller;
    state.isSplitting = true;
    const hasPassword = Boolean(state.session && state.session.hasPassword);

    showProgressModal('Splitting PDF...', 2, 'Preparing local PDF engine...');

    const onProgress = (pct, msg) => {
      updateProgressModal(pct, msg);
    };

    try {
      let outputs = [];

      if (state.activeTab === 'range') {
        if (state.rangeMode === 'custom') {
          const errMsg = validateCustomRanges();
          if (errMsg) throw new Error(errMsg);
          outputs = await engine.splitCustomRanges({
            file: state.file,
            ranges: state.customRanges.map((r) => ({ from: r.from, to: r.to })),
            merge: el.chkMergeRanges.checked,
            baseName: state.baseName,
            hasPassword,
            signal: controller.signal,
            onProgress,
          });
        } else if (state.rangeMode === 'fixed') {
          const step = Math.max(1, parseInt(el.inputFixedEvery.value, 10) || 1);
          outputs = await engine.splitFixedRanges({
            file: state.file,
            step,
            baseName: state.baseName,
            hasPassword,
            signal: controller.signal,
            onProgress,
          });
        } else {
          throw new Error('Smart Auto-Split is currently in progress.');
        }
      } else if (state.activeTab === 'pages') {
        if (state.extractMode === 'all') {
          const allPages = Array.from({ length: state.numPages }, (_, i) => i + 1);
          outputs = await engine.splitPages({
            file: state.file,
            pages: allPages,
            merge: false,
            baseName: state.baseName,
            hasPassword,
            signal: controller.signal,
            onProgress,
          });
        } else {
          if (state.pagesExprError) throw new Error(state.pagesExprError);
          const pages = Array.from(state.selectedPages).sort((a, b) => a - b);
          if (pages.length === 0) throw new Error('Please select at least one page to extract.');
          outputs = await engine.splitPages({
            file: state.file,
            pages,
            merge: el.chkMergeExtracted.checked,
            baseName: state.baseName,
            hasPassword,
            signal: controller.signal,
            onProgress,
          });
        }
      } else if (state.activeTab === 'size') {
        const maxBytes = getMaxBytesTarget();
        if (maxBytes < 10 * 1024) throw new Error('Please enter a maximum file size of at least 10 KB.');
        outputs = await engine.splitBySize({
          file: state.file,
          maxBytes,
          baseName: state.baseName,
          hasPassword,
          signal: controller.signal,
          onProgress,
        });
      }

      hideProgressModal();
      showResultView(outputs);
    } catch (err) {
      hideProgressModal();
      if (engine.isAbortError(err)) {
        return;
      }
      alert(`Split failed: ${(err && err.message) || 'An unexpected error occurred.'}`);
    } finally {
      state.isSplitting = false;
      state.splitAbortController = null;
    }
  }

  function showResultView(outputs) {
    revokeResultUrls();
    state.resultOutputs = outputs.map((item) => ({
      ...item,
      url: URL.createObjectURL(item.blob),
    }));

    const totalSize = state.resultOutputs.reduce((acc, o) => acc + o.size, 0);
    const oversizedCount = state.resultOutputs.filter((o) => o.oversized).length;

    if (state.resultOutputs.length === 1) {
      el.resultHeadline.textContent = 'PDF is ready!';
      el.resultSummary.textContent =
        `Created 1 PDF file (${state.resultOutputs[0].pageCount} ${state.resultOutputs[0].pageCount === 1 ? 'page' : 'pages'}, ${engine.formatBytes(totalSize)}).`;
      el.btnDownloadPrimary.querySelector('span').textContent = 'Download PDF';
    } else {
      el.resultHeadline.textContent = 'PDF has been split!';
      let summary = `Created ${state.resultOutputs.length} PDF files (${engine.formatBytes(totalSize)} total).`;
      if (oversizedCount > 0) {
        summary += ` Note: ${oversizedCount} single-page file${oversizedCount > 1 ? 's' : ''} exceeded the target max size.`;
      }
      el.resultSummary.textContent = summary;
      el.btnDownloadPrimary.querySelector('span').textContent =
        `Download ZIP (${state.resultOutputs.length} files)`;
    }

    // Show File System Access folder save button only when supported
    const canSaveFolder = typeof window.showDirectoryPicker === 'function' && state.resultOutputs.length > 0;
    el.btnSaveToFolder.classList.toggle('hidden', !canSaveFolder);

    // Build individual file rows (cap direct DOM list rendering gracefully if massive)
    const frag = document.createDocumentFragment();
    state.resultOutputs.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'result-file-row';

      const meta = document.createElement('div');
      meta.className = 'result-file-meta';

      const nameEl = document.createElement('div');
      nameEl.className = 'result-file-name';
      nameEl.textContent = item.name;
      nameEl.title = item.name;

      const subEl = document.createElement('div');
      subEl.className = 'result-file-sub';
      subEl.textContent =
        `${item.pageCount} ${item.pageCount === 1 ? 'page' : 'pages'} • ${engine.formatBytes(item.size)}` +
        (item.oversized ? ' • Single page exceeds limit' : '');

      meta.append(nameEl, subEl);

      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'btn-dl-single';
      dlBtn.textContent = 'Download';
      dlBtn.addEventListener('click', () => triggerDownload(item.url, item.name));

      row.append(meta, dlBtn);
      frag.appendChild(row);
    });
    el.resultFilesList.appendChild(frag);

    showView('result');
  }

  function triggerDownload(url, filename) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 250);
  }

  async function handlePrimaryDownload() {
    if (state.resultOutputs.length === 0) return;
    if (state.resultOutputs.length === 1) {
      const single = state.resultOutputs[0];
      triggerDownload(single.url, single.name);
      return;
    }

    if (state.resultZip && state.resultZip.url) {
      triggerDownload(state.resultZip.url, state.resultZip.name);
      return;
    }

    const controller = new AbortController();
    state.splitAbortController = controller;
    showProgressModal('Creating ZIP archive...', 0, 'Packaging PDF files...');
    try {
      const zipName = `${state.baseName}_split_pdfs.zip`;
      const zipResult = await engine.bundleZip(
        state.resultOutputs,
        zipName,
        (pct, msg) => updateProgressModal(pct, msg),
        controller.signal
      );
      zipResult.url = URL.createObjectURL(zipResult.blob);
      state.resultZip = zipResult;
      hideProgressModal();
      triggerDownload(zipResult.url, zipResult.name);
    } catch (err) {
      hideProgressModal();
      if (!engine.isAbortError(err)) {
        alert(`ZIP creation failed: ${(err && err.message) || 'Unknown error.'}`);
      }
    } finally {
      state.splitAbortController = null;
    }
  }

  async function handleSaveToFolder() {
    if (typeof window.showDirectoryPicker !== 'function' || state.resultOutputs.length === 0) {
      return;
    }

    let dirHandle;
    try {
      dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      alert(`Could not access folder: ${(err && err.message) || 'Permission denied.'}`);
      return;
    }

    showProgressModal('Saving files to folder...', 0, 'Starting local write...');
    try {
      for (let i = 0; i < state.resultOutputs.length; i++) {
        const item = state.resultOutputs[i];
        const fileHandle = await dirHandle.getFileHandle(item.name, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(item.blob);
        await writable.close();

        const pct = Math.round(((i + 1) / state.resultOutputs.length) * 100);
        updateProgressModal(pct, `Saved ${i + 1} of ${state.resultOutputs.length}: ${item.name}`);
      }
      hideProgressModal();
    } catch (err) {
      hideProgressModal();
      alert(`Failed saving to folder: ${(err && err.message) || 'Unknown error.'}`);
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* =========================================================================
   * Event Binding
   * ========================================================================= */
  function bindEvents() {
    // Logo resets to Landing
    el.brandLogoLink.addEventListener('click', (e) => {
      e.preventDefault();
      resetToLanding();
    });

    // In-Progress navbar items & All Tools grid
    el.inProgressTriggers.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        openInProgressModal(btn.dataset.tool || 'Tool');
      });
    });
    el.btnCloseInProgress.addEventListener('click', closeInProgressModal);
    el.inProgressBackdrop.addEventListener('click', closeInProgressModal);

    // Escape key closes In-Progress modal
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !el.inProgressModal.classList.contains('hidden')) {
        closeInProgressModal();
      }
    });

    // File selection triggers
    el.btnSelectPdf.addEventListener('click', () => el.pdfFileInput.click());
    el.btnChangePdf.addEventListener('click', () => el.pdfFileInput.click());
    el.pdfFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handleFileSelected(file);
    });

    // Full-page Drag & Drop (works on Landing & Workspace)
    window.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      state.dragDepth += 1;
      el.dropOverlay.classList.remove('hidden');
    });

    window.addEventListener('dragover', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });

    window.addEventListener('dragleave', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      state.dragDepth = Math.max(0, state.dragDepth - 1);
      if (state.dragDepth === 0) {
        el.dropOverlay.classList.add('hidden');
      }
    });

    window.addEventListener('drop', (e) => {
      e.preventDefault();
      state.dragDepth = 0;
      el.dropOverlay.classList.add('hidden');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFileSelected(file);
    });

    // Password Modal
    el.btnSubmitPassword.addEventListener('click', handlePasswordSubmit);
    el.inputPdfPassword.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handlePasswordSubmit();
      }
    });
    el.btnCancelPassword.addEventListener('click', async () => {
      await destroyPendingPasswordSession();
      closePasswordModal();
    });

    // Mode Tabs
    el.splitTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.tab;
        if (!nextTab || nextTab === state.activeTab) return;
        state.activeTab = nextTab;
        state.previewBatchIndex = 0;
        syncTabUI();
        updateSplitCtaState();
        renderPreview();
      });
    });

    // Range Mode Segmented Control
    el.rangeModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        if (!mode || mode === state.rangeMode) return;
        state.rangeMode = mode;
        state.previewBatchIndex = 0;
        syncRangeModeUI();
        updateSplitCtaState();
        renderPreview();
      });
    });

    // Add Custom Range
    el.btnAddRange.addEventListener('click', () => {
      if (!state.numPages) return;
      const last = state.customRanges[state.customRanges.length - 1];
      const nextFrom = last && Number.isInteger(last.to) && last.to < state.numPages ? last.to + 1 : 1;
      const nextTo = state.numPages;
      state.customRanges.push({ id: state.nextRangeId++, from: nextFrom, to: nextTo });
      state.previewBatchIndex = Math.max(0, Math.ceil(state.customRanges.length / RANGES_BATCH_SIZE) - 1);
      renderCustomRangesSidebar();
      updateSplitCtaState();
      renderPreview();
    });

    // Fixed Range Input
    el.inputFixedEvery.addEventListener('input', () => {
      const val = parseInt(el.inputFixedEvery.value, 10);
      state.fixedEvery = val;
      state.previewBatchIndex = 0;
      updateFixedSummary();
      updateSplitCtaState();
      if (Number.isInteger(val) && val >= 1) {
        renderPreview();
      }
    });
    el.inputFixedEvery.addEventListener('blur', () => {
      let val = parseInt(el.inputFixedEvery.value, 10);
      if (!Number.isFinite(val) || val < 1) val = 1;
      if (state.numPages && val > state.numPages) val = state.numPages;
      state.fixedEvery = val;
      el.inputFixedEvery.value = String(val);
      updateFixedSummary();
      updateSplitCtaState();
      renderPreview();
    });

    // Extract Mode Buttons
    el.extractModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.extract;
        if (!mode || mode === state.extractMode) return;
        state.extractMode = mode;
        syncExtractModeUI();
        updatePagesSummary();
        updateSplitCtaState();
        renderPreview();
      });
    });

    // Pages Expression Input (live two-way sync to thumbnails without rebuilding grid)
    el.inputPagesToExtract.addEventListener('input', () => {
      if (!state.numPages) return;
      const parsed = engine.parsePageExpression(el.inputPagesToExtract.value, state.numPages);
      state.pagesExprError = parsed.error;
      if (!parsed.error) {
        state.selectedPages = new Set(parsed.pages);
        el.previewCanvas.querySelectorAll('.pages-grid .page-thumb-card').forEach((card) => {
          const p = parseInt(card.dataset.page, 10);
          setCardSelectionVisual(card, state.selectedPages.has(p));
        });
      }
      updatePagesSummary();
      updateSplitCtaState();
    });

    el.btnSelectAllPages.addEventListener('click', () => {
      if (!state.numPages) return;
      state.selectedPages = new Set(Array.from({ length: state.numPages }, (_, i) => i + 1));
      state.pagesExprError = null;
      el.inputPagesToExtract.value = `1-${state.numPages}`;
      el.previewCanvas.querySelectorAll('.pages-grid .page-thumb-card').forEach((card) => {
        setCardSelectionVisual(card, true);
      });
      updatePagesSummary();
      updateSplitCtaState();
    });

    el.btnClearSelectedPages.addEventListener('click', () => {
      state.selectedPages.clear();
      state.pagesExprError = null;
      el.inputPagesToExtract.value = '';
      el.previewCanvas.querySelectorAll('.pages-grid .page-thumb-card').forEach((card) => {
        setCardSelectionVisual(card, false);
      });
      updatePagesSummary();
      updateSplitCtaState();
    });

    el.chkMergeExtracted.addEventListener('change', updatePagesSummary);

    // Size Controls
    const onSizeChange = () => {
      state.maxSizeValue = parseFloat(el.inputMaxSize.value);
      state.maxSizeUnit = el.selectSizeUnit.value === 'KB' ? 'KB' : 'MB';
      updateSizeSummary();
      updateSplitCtaState();
      if (state.activeTab === 'size') {
        renderPreview();
      }
    };
    el.inputMaxSize.addEventListener('input', onSizeChange);
    el.selectSizeUnit.addEventListener('change', onSizeChange);

    // Pagination Controls
    el.btnPrevBatch.addEventListener('click', () => {
      if (state.previewBatchIndex <= 0) return;
      state.previewBatchIndex -= 1;
      renderPreview();
      if (el.previewScroll) el.previewScroll.scrollTop = 0;
    });
    el.btnNextBatch.addEventListener('click', () => {
      state.previewBatchIndex += 1;
      renderPreview();
      if (el.previewScroll) el.previewScroll.scrollTop = 0;
    });

    // Split CTA & Cancel
    el.btnSplitPdf.addEventListener('click', executeSplit);
    el.btnCancelSplit.addEventListener('click', () => {
      if (state.splitAbortController) {
        state.splitAbortController.abort();
      }
    });

    // Result Actions
    el.btnDownloadPrimary.addEventListener('click', handlePrimaryDownload);
    el.btnSaveToFolder.addEventListener('click', handleSaveToFolder);
    el.btnSplitAnother.addEventListener('click', resetToLanding);
    el.btnBackToEdit.addEventListener('click', () => {
      revokeResultUrls();
      showView('workspace');
      renderPreview();
    });

    // Strict cleanup on tab unload
    window.addEventListener('pagehide', () => {
      revokeResultUrls();
      if (state.session) {
        state.session.destroy();
      }
    });
  }

  bindEvents();
  showView('landing');
})();
