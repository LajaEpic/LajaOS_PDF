/**
 * PDF Ultra Splitter — 100% Client-Side Streaming Preview & Chunked Split Engine
 * Exposes window.PdfSplitEngine
 */
(function (global) {
  'use strict';

  const DEFAULT_RANGE_CHUNK_SIZE = 65536; // 64 KB chunks for PDFDataRangeTransport
  const DEFAULT_CACHE_LIMIT = 60;         // Bounded LRU thumbnail cache
  const DEFAULT_MAX_CONCURRENT = 3;       // Max parallel page.render() calls
  const DEFAULT_THUMB_MAX_WIDTH = 240;    // Compact thumbnail width in px
  const DEFAULT_THUMB_MAX_HEIGHT = 340;   // Safety cap for ultra-tall pages
  const DEFAULT_JPEG_QUALITY = 0.78;
  const DEFAULT_CHUNK_PAGES = 20;         // Yield to UI every ~20 pages

  // Configure PDF.js worker relative to index.html (works on localhost & GitHub Pages)
  if (global.pdfjsLib && global.pdfjsLib.GlobalWorkerOptions) {
    global.pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.js';
  }

  /* =========================================================================
   * Utility & Expression Helpers
   * ========================================================================= */

  function formatBytes(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const idx = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
    const val = n / Math.pow(1024, idx);
    if (idx === 0) return `${Math.round(val)} B`;
    if (idx === 1) return `${val >= 100 ? Math.round(val) : val.toFixed(1)} KB`;
    return `${val.toFixed(2)} MB`;
  }

  function sanitizeBaseName(filename) {
    const raw = String(filename || 'document').trim();
    const withoutExt = raw.replace(/\.pdf$/i, '');
    const cleaned = withoutExt
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
      .replace(/\s+/g, ' ')
      .replace(/^[.\s_]+|[.\s_]+$/g, '');
    return cleaned || 'document';
  }

  function padNumber(num, maxNum) {
    const digits = Math.max(2, String(Math.max(1, maxNum || 1)).length);
    return String(num).padStart(digits, '0');
  }

  function yieldToUI() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  function createAbortError(message = 'Operation cancelled.') {
    if (typeof DOMException === 'function') {
      return new DOMException(message, 'AbortError');
    }
    const err = new Error(message);
    err.name = 'AbortError';
    return err;
  }

  function isAbortError(err) {
    return Boolean(err && (err.name === 'AbortError' || err.code === 'ABORT_ERR'));
  }

  function checkAborted(signal) {
    if (signal && signal.aborted) {
      throw createAbortError();
    }
  }

  /**
   * Converts an array of page numbers (e.g. [1,2,3,5,8,9,10]) to "1-3, 5, 8-10"
   */
  function compressPagesToExpression(pageNumbers) {
    if (!Array.isArray(pageNumbers) || pageNumbers.length === 0) return '';
    const sorted = Array.from(
      new Set(
        pageNumbers
          .map((n) => parseInt(n, 10))
          .filter((n) => Number.isFinite(n) && n >= 1)
      )
    ).sort((a, b) => a - b);

    if (sorted.length === 0) return '';

    const parts = [];
    let start = sorted[0];
    let end = sorted[0];

    for (let i = 1; i < sorted.length; i++) {
      const curr = sorted[i];
      if (curr === end + 1) {
        end = curr;
      } else {
        parts.push(start === end ? `${start}` : `${start}-${end}`);
        start = curr;
        end = curr;
      }
    }
    parts.push(start === end ? `${start}` : `${start}-${end}`);
    return parts.join(', ');
  }

  /**
   * Parses page expression like "1-5, 8, 11-20" into deduplicated sorted pages & merged ranges.
   * Returns { pages: number[], ranges: Array<{from, to}>, error: string|null }
   */
  function parsePageExpression(expr, totalPages) {
    const raw = String(expr || '').trim();
    if (!raw) {
      return { pages: [], ranges: [], error: null };
    }

    const maxPage = Math.max(1, parseInt(totalPages, 10) || 0);
    const tokens = raw.split(/[,;]+/).map((t) => t.trim()).filter(Boolean);
    const pageSet = new Set();

    for (const token of tokens) {
      const normalized = token.replace(/[–—]/g, '-');
      const rangeMatch = normalized.match(/^(\d+)\s*-\s*(\d+)$/);
      const singleMatch = normalized.match(/^(\d+)$/);

      if (rangeMatch) {
        const start = parseInt(rangeMatch[1], 10);
        const end = parseInt(rangeMatch[2], 10);
        if (start < 1 || end < 1) {
          return { pages: [], ranges: [], error: `Page numbers must be at least 1 ("${token}").` };
        }
        if (start > end) {
          return { pages: [], ranges: [], error: `Start page cannot exceed end page ("${token}").` };
        }
        if (end > maxPage) {
          return { pages: [], ranges: [], error: `Page ${end} exceeds total page count (${maxPage}).` };
        }
        for (let p = start; p <= end; p++) {
          pageSet.add(p);
        }
      } else if (singleMatch) {
        const p = parseInt(singleMatch[1], 10);
        if (p < 1 || p > maxPage) {
          return { pages: [], ranges: [], error: `Page ${p} is out of bounds (1-${maxPage}).` };
        }
        pageSet.add(p);
      } else {
        return { pages: [], ranges: [], error: `Invalid page syntax: "${token}". Use format like 1-5, 8, 11-20.` };
      }
    }

    const pages = Array.from(pageSet).sort((a, b) => a - b);
    const ranges = [];
    if (pages.length > 0) {
      let start = pages[0];
      let end = pages[0];
      for (let i = 1; i < pages.length; i++) {
        if (pages[i] === end + 1) {
          end = pages[i];
        } else {
          ranges.push({ from: start, to: end });
          start = pages[i];
          end = pages[i];
        }
      }
      ranges.push({ from: start, to: end });
    }

    return { pages, ranges, error: null };
  }

  /**
   * Computes fixed page ranges [{ from, to }, ...]
   */
  function computeFixedRanges(totalPages, step) {
    const total = Math.max(0, parseInt(totalPages, 10) || 0);
    const size = Math.max(1, parseInt(step, 10) || 1);
    const ranges = [];
    for (let from = 1; from <= total; from += size) {
      ranges.push({ from, to: Math.min(total, from + size - 1) });
    }
    return ranges;
  }

  function formatRangeFileLabel(from, to) {
    return from === to ? `p${from}` : `p${from}-${to}`;
  }

  /* =========================================================================
   * Byte-Range Transport (Zero full-file load for preview!)
   * ========================================================================= */

  function createFileRangeTransport(file) {
    const pdfjsLib = global.pdfjsLib;
    if (!pdfjsLib || !pdfjsLib.PDFDataRangeTransport) {
      return null;
    }

    class FileRangeTransport extends pdfjsLib.PDFDataRangeTransport {
      constructor(targetFile) {
        // progressiveDone=true tells pdf.js to use random-access range reads directly
        super(targetFile.size, new Uint8Array(0), true);
        this.file = targetFile;
        this._aborted = false;
        this.bytesRead = 0;
        this.rangeRequests = 0;
      }

      requestDataRange(begin, end) {
        if (this._aborted) return;
        const safeBegin = Math.max(0, Math.min(begin, this.file.size));
        const safeEnd = Math.max(safeBegin, Math.min(end, this.file.size));
        this.rangeRequests += 1;

        this.file
          .slice(safeBegin, safeEnd)
          .arrayBuffer()
          .then((buffer) => {
            if (this._aborted) return;
            this.bytesRead += buffer.byteLength;
            this.onDataRange(safeBegin, new Uint8Array(buffer));
          })
          .catch((err) => {
            if (!this._aborted) {
              console.warn('[PdfSplitEngine] Range read failed:', safeBegin, safeEnd, err);
            }
          });
      }

      abort() {
        this._aborted = true;
      }
    }

    return new FileRangeTransport(file);
  }

  function classifyPasswordError(err) {
    if (!err || err.name !== 'PasswordException') return null;
    const pdfjsLib = global.pdfjsLib;
    const responses = pdfjsLib && pdfjsLib.PasswordResponses;
    const isIncorrect = responses && err.code === responses.INCORRECT_PASSWORD;
    const wrapped = new Error(
      isIncorrect
        ? 'Incorrect password. Please try again.'
        : 'This PDF is password-protected.'
    );
    wrapped.code = isIncorrect ? 'INCORRECT_PASSWORD' : 'NEED_PASSWORD';
    wrapped.cause = err;
    return wrapped;
  }

  /* =========================================================================
   * Streaming Preview Session with Bounded LRU Cache & Render Queue
   * ========================================================================= */

  class PdfPreviewSession {
    constructor(file, options = {}) {
      this.file = file;
      this.maxCacheEntries = options.maxCacheEntries || DEFAULT_CACHE_LIMIT;
      this.maxConcurrent = options.maxConcurrent || DEFAULT_MAX_CONCURRENT;
      this.thumbMaxWidth = options.thumbMaxWidth || DEFAULT_THUMB_MAX_WIDTH;
      this.thumbMaxHeight = options.thumbMaxHeight || DEFAULT_THUMB_MAX_HEIGHT;
      this.jpegQuality = options.jpegQuality || DEFAULT_JPEG_QUALITY;
      this.rangeChunkSize = options.rangeChunkSize || DEFAULT_RANGE_CHUNK_SIZE;

      this.loadingTask = null;
      this.pdfDoc = null;
      this.transport = null;
      this.numPages = 0;
      this.usedFallback = false;
      this.hasPassword = false;

      // Bounded LRU cache: Map<pageNum, { url, isObjectUrl, width, height, pageNum }>
      this._cache = new Map();
      // In-flight queue & tracking
      this._queue = [];
      this._pendingMap = new Map(); // pageNum -> { promise, resolve, reject, task, cancelled }
      this._activeCount = 0;
      this._generation = 0;
      this._destroyed = false;
    }

    async open(password) {
      if (this._destroyed) {
        throw new Error('Preview session has been destroyed.');
      }
      const pdfjsLib = global.pdfjsLib;
      if (!pdfjsLib) {
        throw new Error('PDF.js library failed to load.');
      }
      if (!this.file || this.file.size === 0) {
        throw new Error('The selected file is empty (0 bytes).');
      }

      // Close any previous failed attempt cleanly
      await this._closeDocument();

      if (password) {
        this.hasPassword = true;
      }

      // Attempt 1: Streaming byte-range transport (reads only xref + visible pages)
      const transport = createFileRangeTransport(this.file);
      if (transport) {
        try {
          this.transport = transport;
          const opts = {
            range: transport,
            length: this.file.size,
            rangeChunkSize: this.rangeChunkSize,
            disableAutoFetch: true,
            disableStream: true,
            disableRange: false,
            password: password || undefined,
          };
          const loadingTask = pdfjsLib.getDocument(opts);
          this.loadingTask = loadingTask;
          this.pdfDoc = await loadingTask.promise;
          this.numPages = this.pdfDoc.numPages;
          this.usedFallback = false;
          return {
            numPages: this.numPages,
            usedFallback: false,
            bytesReadForOpen: transport.bytesRead,
          };
        } catch (err) {
          const pwErr = classifyPasswordError(err);
          if (pwErr) {
            await this._closeDocument();
            throw pwErr;
          }
          if (this._destroyed) {
            throw createAbortError();
          }
          console.warn('[PdfSplitEngine] Range transport failed, falling back to full buffer:', err);
          await this._closeDocument();
        }
      }

      // Attempt 2: Single clean fallback to full ArrayBuffer for unusual PDFs
      const buffer = await this.file.arrayBuffer();
      if (this._destroyed) {
        throw createAbortError();
      }
      try {
        const loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(buffer),
          password: password || undefined,
          disableAutoFetch: true,
          disableStream: true,
        });
        this.loadingTask = loadingTask;
        this.pdfDoc = await loadingTask.promise;
        this.numPages = this.pdfDoc.numPages;
        this.usedFallback = true;
        return {
          numPages: this.numPages,
          usedFallback: true,
          bytesReadForOpen: buffer.byteLength,
        };
      } catch (err) {
        const pwErr = classifyPasswordError(err);
        await this._closeDocument();
        if (pwErr) throw pwErr;
        throw err;
      }
    }

    async _closeDocument() {
      if (this.transport) {
        try {
          this.transport.abort();
        } catch (_) {}
        this.transport = null;
      }
      if (this.pdfDoc) {
        try {
          await this.pdfDoc.destroy();
        } catch (_) {}
        this.pdfDoc = null;
      }
      if (this.loadingTask) {
        try {
          await this.loadingTask.destroy();
        } catch (_) {}
        this.loadingTask = null;
      }
    }

    getCachedThumbnail(pageNum) {
      if (!this._cache.has(pageNum)) return null;
      const entry = this._cache.get(pageNum);
      // Refresh LRU position
      this._cache.delete(pageNum);
      this._cache.set(pageNum, entry);
      return entry;
    }

    _setCacheEntry(pageNum, entry) {
      if (this._cache.has(pageNum)) {
        const prev = this._cache.get(pageNum);
        this._cache.delete(pageNum);
        if (prev && prev.isObjectUrl && prev.url !== entry.url) {
          try {
            URL.revokeObjectURL(prev.url);
          } catch (_) {}
        }
      }
      this._cache.set(pageNum, entry);
      while (this._cache.size > this.maxCacheEntries) {
        const oldestKey = this._cache.keys().next().value;
        const oldest = this._cache.get(oldestKey);
        this._cache.delete(oldestKey);
        if (oldest && oldest.isObjectUrl) {
          try {
            URL.revokeObjectURL(oldest.url);
          } catch (_) {}
        }
      }
    }

    clearCache() {
      for (const entry of this._cache.values()) {
        if (entry && entry.isObjectUrl) {
          try {
            URL.revokeObjectURL(entry.url);
          } catch (_) {}
        }
      }
      this._cache.clear();
    }

    requestThumbnail(pageNum, options = {}) {
      if (this._destroyed || !this.pdfDoc) {
        return Promise.resolve(null);
      }
      const p = parseInt(pageNum, 10);
      if (!Number.isFinite(p) || p < 1 || p > this.numPages) {
        return Promise.resolve(null);
      }

      // 1. Instant LRU cache hit
      const cached = this.getCachedThumbnail(p);
      if (cached) {
        return Promise.resolve(cached);
      }

      // 2. Deduplicate in-flight requests
      if (this._pendingMap.has(p)) {
        return this._pendingMap.get(p).promise;
      }

      const gen = this._generation;
      let resolveFn;
      const promise = new Promise((resolve) => {
        resolveFn = resolve;
      });

      const job = {
        pageNum: p,
        gen,
        promise,
        resolve: resolveFn,
        renderTask: null,
        cancelled: false,
        started: false,
      };

      this._pendingMap.set(p, job);
      if (options.priority) {
        this._queue.unshift(job);
      } else {
        this._queue.push(job);
      }

      this._pumpQueue();
      return promise;
    }

    _pumpQueue() {
      if (this._destroyed || !this.pdfDoc) return;
      while (this._activeCount < this.maxConcurrent && this._queue.length > 0) {
        const job = this._queue.shift();
        if (!job || job.cancelled || job.gen !== this._generation) {
          if (job) {
            this._pendingMap.delete(job.pageNum);
            job.resolve(null);
          }
          continue;
        }
        job.started = true;
        this._activeCount += 1;
        this._executeRender(job);
      }
    }

    async _executeRender(job) {
      let page = null;
      let canvas = null;

      try {
        if (this._destroyed || job.cancelled || job.gen !== this._generation || !this.pdfDoc) {
          return job.resolve(null);
        }

        // Re-check cache in case populated concurrently
        const cached = this.getCachedThumbnail(job.pageNum);
        if (cached) {
          return job.resolve(cached);
        }

        page = await this.pdfDoc.getPage(job.pageNum);
        if (this._destroyed || job.cancelled || job.gen !== this._generation) {
          return job.resolve(null);
        }

        const baseViewport = page.getViewport({ scale: 1 });
        const widthScale = this.thumbMaxWidth / Math.max(1, baseViewport.width);
        const heightScale = this.thumbMaxHeight / Math.max(1, baseViewport.height);
        const scale = Math.max(0.08, Math.min(widthScale, heightScale, 2.0));
        const viewport = page.getViewport({ scale });

        canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));

        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) {
          return job.resolve(null);
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const renderTask = page.render({
          canvasContext: ctx,
          viewport,
        });
        job.renderTask = renderTask;

        await renderTask.promise;

        if (this._destroyed || job.cancelled || job.gen !== this._generation) {
          return job.resolve(null);
        }

        const entry = await this._canvasToThumbnailEntry(canvas, job.pageNum);
        if (this._destroyed || job.cancelled || job.gen !== this._generation) {
          if (entry && entry.isObjectUrl) {
            try {
              URL.revokeObjectURL(entry.url);
            } catch (_) {}
          }
          return job.resolve(null);
        }

        if (entry) {
          this._setCacheEntry(job.pageNum, entry);
          job.resolve(entry);
        } else {
          job.resolve(null);
        }
      } catch (err) {
        if (!job.cancelled && err && err.name !== 'RenderingCancelledException') {
          console.warn(`[PdfSplitEngine] Failed to render page ${job.pageNum}:`, err);
        }
        job.resolve(null);
      } finally {
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
          canvas = null;
        }
        if (page) {
          try {
            page.cleanup();
          } catch (_) {}
          page = null;
        }
        if (this._pendingMap.get(job.pageNum) === job) {
          this._pendingMap.delete(job.pageNum);
        }
        this._activeCount = Math.max(0, this._activeCount - 1);
        this._pumpQueue();
      }
    }

    _canvasToThumbnailEntry(canvas, pageNum) {
      const width = canvas.width;
      const height = canvas.height;

      if (typeof canvas.toBlob === 'function') {
        return new Promise((resolve) => {
          try {
            canvas.toBlob(
              (blob) => {
                if (blob) {
                  resolve({
                    pageNum,
                    url: URL.createObjectURL(blob),
                    isObjectUrl: true,
                    width,
                    height,
                  });
                } else {
                  try {
                    resolve({
                      pageNum,
                      url: canvas.toDataURL('image/jpeg', this.jpegQuality),
                      isObjectUrl: false,
                      width,
                      height,
                    });
                  } catch (_) {
                    resolve(null);
                  }
                }
              },
              'image/jpeg',
              this.jpegQuality
            );
          } catch (_) {
            resolve(null);
          }
        });
      }

      try {
        return Promise.resolve({
          pageNum,
          url: canvas.toDataURL('image/jpeg', this.jpegQuality),
          isObjectUrl: false,
          width,
          height,
        });
      } catch (_) {
        return Promise.resolve(null);
      }
    }

    cancelPending() {
      this._generation += 1;

      while (this._queue.length > 0) {
        const job = this._queue.shift();
        job.cancelled = true;
        this._pendingMap.delete(job.pageNum);
        job.resolve(null);
      }

      for (const job of this._pendingMap.values()) {
        job.cancelled = true;
        if (job.renderTask && typeof job.renderTask.cancel === 'function') {
          try {
            job.renderTask.cancel();
          } catch (_) {}
        }
      }
    }

    async destroy() {
      this._destroyed = true;
      this.cancelPending();
      this.clearCache();
      await this._closeDocument();
    }
  }

  /* =========================================================================
   * Chunked Async PDF Splitting (pdf-lib)
   * ========================================================================= */

  async function _loadSourcePdfDoc({ file, hasPassword, signal, onProgress }) {
    const PDFLib = global.PDFLib;
    if (!PDFLib || !PDFLib.PDFDocument) {
      throw new Error('pdf-lib library failed to load.');
    }
    checkAborted(signal);

    if (onProgress) {
      onProgress(3, 'Loading PDF structure...');
    }

    if (hasPassword) {
      throw new Error(
        'This PDF is protected by a user password. Client-side splitting (pdf-lib) cannot decrypt strongly encrypted PDFs. Please remove the password protection first (e.g., print to PDF) and try again.'
      );
    }

    const bytes = await file.arrayBuffer();
    checkAborted(signal);

    try {
      return await PDFLib.PDFDocument.load(bytes, { updateMetadata: false });
    } catch (err) {
      const msg = String((err && err.message) || '').toLowerCase();
      if (msg.includes('encrypt') || msg.includes('password')) {
        try {
          // Owner-permission-only PDFs can often be copied with ignoreEncryption
          return await PDFLib.PDFDocument.load(bytes, {
            ignoreEncryption: true,
            updateMetadata: false,
          });
        } catch (innerErr) {
          throw new Error(
            'This PDF uses encryption that cannot be decrypted client-side for splitting. Please save an unencrypted copy first and try again.'
          );
        }
      }
      throw err;
    }
  }

  async function _copyPagesChunked(destDoc, srcDoc, zeroBasedIndices, signal, onChunkDone, chunkSize = DEFAULT_CHUNK_PAGES) {
    for (let i = 0; i < zeroBasedIndices.length; i += chunkSize) {
      checkAborted(signal);
      const slice = zeroBasedIndices.slice(i, i + chunkSize);
      const copied = await destDoc.copyPages(srcDoc, slice);
      for (let j = 0; j < copied.length; j++) {
        destDoc.addPage(copied[j]);
      }
      if (onChunkDone) {
        onChunkDone(Math.min(i + chunkSize, zeroBasedIndices.length));
      }
      await yieldToUI();
    }
  }

  async function _saveDocAsOutput(doc, name, pageCount, extra = {}) {
    const bytes = await doc.save({ useObjectStreams: true });
    const blob = new Blob([bytes], { type: 'application/pdf' });
    return Object.assign(
      {
        name,
        blob,
        pageCount,
        size: blob.size,
      },
      extra
    );
  }

  function _normalizeRangeList(ranges, totalPages) {
    if (!Array.isArray(ranges) || ranges.length === 0) {
      throw new Error('Please specify at least one valid page range.');
    }
    return ranges.map((r, idx) => {
      const from = parseInt(r.from, 10);
      const to = parseInt(r.to, 10);
      if (!Number.isFinite(from) || !Number.isFinite(to)) {
        throw new Error(`Range ${idx + 1} contains invalid page numbers.`);
      }
      if (from < 1 || to < 1 || from > totalPages || to > totalPages) {
        throw new Error(`Range ${idx + 1} (${from}-${to}) is outside 1-${totalPages}.`);
      }
      if (from > to) {
        throw new Error(`Range ${idx + 1} start page (${from}) cannot exceed end page (${to}).`);
      }
      return { from, to };
    });
  }

  /**
   * Custom Ranges Split
   */
  async function splitCustomRanges({ file, ranges, merge, baseName, hasPassword, signal, onProgress }) {
    const srcDoc = await _loadSourcePdfDoc({ file, hasPassword, signal, onProgress });
    const totalPages = srcDoc.getPageCount();
    const validRanges = _normalizeRangeList(ranges, totalPages);
    const safeBase = sanitizeBaseName(baseName || file.name);
    const PDFLib = global.PDFLib;

    const totalOutputPages = validRanges.reduce((sum, r) => sum + (r.to - r.from + 1), 0);
    let processedPages = 0;
    const reportPageProgress = (deltaLabel) => {
      if (!onProgress) return;
      const pct = 6 + Math.min(90, Math.round((processedPages / Math.max(1, totalOutputPages)) * 90));
      onProgress(pct, deltaLabel);
    };

    if (merge) {
      const indices = [];
      for (const r of validRanges) {
        for (let p = r.from; p <= r.to; p++) {
          indices.push(p - 1);
        }
      }
      const outDoc = await PDFLib.PDFDocument.create();
      await _copyPagesChunked(outDoc, srcDoc, indices, signal, (countInDoc) => {
        processedPages = countInDoc;
        reportPageProgress(`Merging page ${processedPages} of ${totalOutputPages}...`);
      });
      checkAborted(signal);
      if (onProgress) onProgress(97, 'Finalizing merged PDF...');
      const output = await _saveDocAsOutput(outDoc, `${safeBase}_merged_ranges.pdf`, indices.length);
      if (onProgress) onProgress(100, 'Done!');
      return [output];
    }

    const outputs = [];
    for (let i = 0; i < validRanges.length; i++) {
      checkAborted(signal);
      const r = validRanges[i];
      const indices = [];
      for (let p = r.from; p <= r.to; p++) {
        indices.push(p - 1);
      }
      const baseProcessed = processedPages;
      const outDoc = await PDFLib.PDFDocument.create();
      await _copyPagesChunked(outDoc, srcDoc, indices, signal, (countInDoc) => {
        processedPages = baseProcessed + countInDoc;
        reportPageProgress(`Building range ${i + 1} of ${validRanges.length} (pages ${r.from}-${r.to})...`);
      });
      checkAborted(signal);
      const outName = `${safeBase}_range_${i + 1}_${formatRangeFileLabel(r.from, r.to)}.pdf`;
      outputs.push(await _saveDocAsOutput(outDoc, outName, indices.length));
      await yieldToUI();
    }

    if (onProgress) onProgress(100, 'Done!');
    return outputs;
  }

  /**
   * Fixed Ranges Split
   */
  async function splitFixedRanges({ file, step, baseName, hasPassword, signal, onProgress }) {
    const srcDoc = await _loadSourcePdfDoc({ file, hasPassword, signal, onProgress });
    const totalPages = srcDoc.getPageCount();
    const safeStep = Math.max(1, parseInt(step, 10) || 1);
    const ranges = computeFixedRanges(totalPages, safeStep);
    const safeBase = sanitizeBaseName(baseName || file.name);
    const PDFLib = global.PDFLib;

    let processedPages = 0;
    const outputs = [];

    for (let i = 0; i < ranges.length; i++) {
      checkAborted(signal);
      const r = ranges[i];
      const indices = [];
      for (let p = r.from; p <= r.to; p++) {
        indices.push(p - 1);
      }
      const baseProcessed = processedPages;
      const outDoc = await PDFLib.PDFDocument.create();
      await _copyPagesChunked(outDoc, srcDoc, indices, signal, (countInDoc) => {
        processedPages = baseProcessed + countInDoc;
        if (onProgress) {
          const pct = 6 + Math.min(92, Math.round((processedPages / Math.max(1, totalPages)) * 92));
          onProgress(pct, `Creating part ${i + 1} of ${ranges.length} (${formatRangeFileLabel(r.from, r.to)})...`);
        }
      });
      checkAborted(signal);
      const partLabel = padNumber(i + 1, ranges.length);
      const outName = `${safeBase}_part_${partLabel}_${formatRangeFileLabel(r.from, r.to)}.pdf`;
      outputs.push(await _saveDocAsOutput(outDoc, outName, indices.length));
      await yieldToUI();
    }

    if (onProgress) onProgress(100, 'Done!');
    return outputs;
  }

  /**
   * Extract Pages Split (all or selected, merged or separate)
   */
  async function splitPages({ file, pages, merge, baseName, hasPassword, signal, onProgress }) {
    const srcDoc = await _loadSourcePdfDoc({ file, hasPassword, signal, onProgress });
    const totalPages = srcDoc.getPageCount();
    const safeBase = sanitizeBaseName(baseName || file.name);
    const PDFLib = global.PDFLib;

    const validPages = Array.isArray(pages)
      ? Array.from(new Set(pages.map((n) => parseInt(n, 10)).filter((n) => n >= 1 && n <= totalPages))).sort((a, b) => a - b)
      : [];

    if (validPages.length === 0) {
      throw new Error('Please select at least one valid page to extract.');
    }

    if (merge) {
      const indices = validPages.map((p) => p - 1);
      const outDoc = await PDFLib.PDFDocument.create();
      await _copyPagesChunked(outDoc, srcDoc, indices, signal, (doneCount) => {
        if (onProgress) {
          const pct = 6 + Math.min(90, Math.round((doneCount / validPages.length) * 90));
          onProgress(pct, `Extracting page ${doneCount} of ${validPages.length}...`);
        }
      });
      checkAborted(signal);
      if (onProgress) onProgress(97, 'Saving extracted PDF...');
      const output = await _saveDocAsOutput(outDoc, `${safeBase}_extracted_pages.pdf`, validPages.length);
      if (onProgress) onProgress(100, 'Done!');
      return [output];
    }

    const outputs = [];
    for (let i = 0; i < validPages.length; i++) {
      checkAborted(signal);
      const p = validPages[i];
      const outDoc = await PDFLib.PDFDocument.create();
      const [copiedPage] = await outDoc.copyPages(srcDoc, [p - 1]);
      outDoc.addPage(copiedPage);
      const outName = `${safeBase}_page_${padNumber(p, totalPages)}.pdf`;
      outputs.push(await _saveDocAsOutput(outDoc, outName, 1));

      if (onProgress) {
        const pct = 6 + Math.min(92, Math.round(((i + 1) / validPages.length) * 92));
        onProgress(pct, `Extracting page ${p} (${i + 1} of ${validPages.length})...`);
      }
      if ((i + 1) % DEFAULT_CHUNK_PAGES === 0) {
        await yieldToUI();
      }
    }

    if (onProgress) onProgress(100, 'Done!');
    return outputs;
  }

  /**
   * Smart Size-Targeted Split
   * Uses adaptive bytes/page estimation + fast save() verification so every multi-page chunk <= maxBytes.
   */
  async function splitBySize({ file, maxBytes, baseName, hasPassword, signal, onProgress }) {
    const limit = Math.max(10 * 1024, Math.floor(Number(maxBytes) || 0));
    const srcDoc = await _loadSourcePdfDoc({ file, hasPassword, signal, onProgress });
    const totalPages = srcDoc.getPageCount();
    const safeBase = sanitizeBaseName(baseName || file.name);
    const PDFLib = global.PDFLib;

    async function buildAndSaveRange(startIdx, count) {
      const doc = await PDFLib.PDFDocument.create();
      const indices = [];
      for (let k = 0; k < count; k++) {
        indices.push(startIdx + k);
      }
      await _copyPagesChunked(doc, srcDoc, indices, signal, null, DEFAULT_CHUNK_PAGES);
      checkAborted(signal);
      const bytes = await doc.save({ useObjectStreams: true });
      return bytes;
    }

    const outputs = [];
    let avgBytesPerPage = Math.max(2048, file.size / Math.max(1, totalPages));
    let cursor = 0;
    let partIndex = 1;

    while (cursor < totalPages) {
      checkAborted(signal);
      const remaining = totalPages - cursor;
      let count = Math.max(1, Math.min(remaining, Math.floor((limit * 0.90) / avgBytesPerPage)));

      if (onProgress) {
        const pct = 6 + Math.min(90, Math.round((cursor / totalPages) * 90));
        onProgress(pct, `Optimizing size chunk ${partIndex} (starting at page ${cursor + 1}/${totalPages})...`);
      }

      let candidateBytes = await buildAndSaveRange(cursor, count);
      let candidateCount = count;

      // Shrink if candidate exceeded maxBytes and has >1 page
      let guard = 0;
      while (candidateBytes.byteLength > limit && candidateCount > 1 && guard < 12) {
        checkAborted(signal);
        guard += 1;
        const ratio = (limit * 0.92) / candidateBytes.byteLength;
        const nextCount = Math.max(1, Math.min(candidateCount - 1, Math.floor(candidateCount * ratio)));
        candidateBytes = await buildAndSaveRange(cursor, nextCount);
        candidateCount = nextCount;
        await yieldToUI();
      }

      // Gently expand if we have room and more pages left (at most 2 probe passes)
      let expandTries = 0;
      while (
        candidateBytes.byteLength < limit * 0.82 &&
        cursor + candidateCount < totalPages &&
        expandTries < 2
      ) {
        checkAborted(signal);
        expandTries += 1;
        const measuredBpp = Math.max(512, candidateBytes.byteLength / candidateCount);
        const targetTotal = Math.min(
          totalPages - cursor,
          Math.floor((limit * 0.94) / measuredBpp)
        );
        if (targetTotal <= candidateCount) break;

        const expandedBytes = await buildAndSaveRange(cursor, targetTotal);
        if (expandedBytes.byteLength <= limit) {
          candidateBytes = expandedBytes;
          candidateCount = targetTotal;
        } else {
          // One midpoint try if jump was too big
          const midCount = candidateCount + Math.floor((targetTotal - candidateCount) / 2);
          if (midCount > candidateCount) {
            const midBytes = await buildAndSaveRange(cursor, midCount);
            if (midBytes.byteLength <= limit) {
              candidateBytes = midBytes;
              candidateCount = midCount;
            }
          }
          break;
        }
        await yieldToUI();
      }

      const oversized = candidateCount === 1 && candidateBytes.byteLength > limit;
      const fromPage = cursor + 1;
      const toPage = cursor + candidateCount;
      const blob = new Blob([candidateBytes], { type: 'application/pdf' });
      const outName = `${safeBase}_size_part_${padNumber(partIndex, Math.ceil(totalPages / Math.max(1, candidateCount)))}_${formatRangeFileLabel(fromPage, toPage)}.pdf`;

      outputs.push({
        name: outName,
        blob,
        pageCount: candidateCount,
        size: blob.size,
        oversized,
      });

      // Update rolling estimate
      const observedBpp = Math.max(512, candidateBytes.byteLength / candidateCount);
      avgBytesPerPage = avgBytesPerPage * 0.35 + observedBpp * 0.65;

      cursor += candidateCount;
      partIndex += 1;
      await yieldToUI();
    }

    if (onProgress) onProgress(100, 'Done!');
    return outputs;
  }

  /* =========================================================================
   * Fast Zero-Recompression ZIP Bundling (STORE)
   * ========================================================================= */

  async function bundleZip(outputs, zipName, onProgress, signal) {
    const JSZip = global.JSZip;
    if (!JSZip) {
      throw new Error('JSZip library failed to load.');
    }
    checkAborted(signal);

    const zip = new JSZip();
    const usedNames = new Set();

    for (const item of outputs) {
      checkAborted(signal);
      let fileName = item.name;
      if (usedNames.has(fileName)) {
        const dot = fileName.lastIndexOf('.');
        const stem = dot >= 0 ? fileName.slice(0, dot) : fileName;
        const ext = dot >= 0 ? fileName.slice(dot) : '';
        let suffix = 2;
        while (usedNames.has(`${stem}_${suffix}${ext}`)) suffix += 1;
        fileName = `${stem}_${suffix}${ext}`;
      }
      usedNames.add(fileName);
      zip.file(fileName, item.blob, { compression: 'STORE' });
    }

    if (onProgress) {
      onProgress(0, 'Packaging ZIP archive...');
    }

    const blob = await zip.generateAsync(
      {
        type: 'blob',
        compression: 'STORE',
      },
      (metadata) => {
        if (signal && signal.aborted) return;
        if (onProgress) {
          const pct = Math.min(99, Math.round(metadata.percent || 0));
          onProgress(pct, `Packaging ZIP archive (${pct}%)...`);
        }
      }
    );

    checkAborted(signal);

    if (onProgress) {
      onProgress(100, 'ZIP ready!');
    }

    return {
      name: zipName || 'split_pdfs.zip',
      blob,
      size: blob.size,
      count: outputs.length,
    };
  }

  global.PdfSplitEngine = {
    PdfPreviewSession,
    formatBytes,
    sanitizeBaseName,
    padNumber,
    parsePageExpression,
    compressPagesToExpression,
    computeFixedRanges,
    splitCustomRanges,
    splitFixedRanges,
    splitPages,
    splitBySize,
    bundleZip,
    isAbortError,
  };
})(window);
