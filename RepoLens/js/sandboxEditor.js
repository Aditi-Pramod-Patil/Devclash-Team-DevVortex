// sandboxEditor.js — Sandbox Editor Engine
// Manages file edits, deletions, restore, change tracking, and ZIP export.
// Runs entirely client-side. Never touches the original GitHub repo.

(function () {
    'use strict';

    // ── State ────────────────────────────────────────────────
    // Map<filePath, { original: string, modified: string|null, status: 'unchanged'|'edited'|'deleted' }>
    const fileStore = new Map();
    const contentCache = new Map(); // raw GitHub content cache
    let onChangeCallbacks = [];

    // ── Content cache (fetch once, serve forever) ────────────
    async function fetchContent(filePath) {
        if (contentCache.has(filePath)) return contentCache.get(filePath);

        const repo = window.mockRepoData;
        if (!repo || !repo.meta) throw new Error('No repository loaded');

        const { owner, repo: repoName, branch } = repo.meta;
        const url = `https://raw.githubusercontent.com/${owner}/${repoName}/${branch}/${filePath}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Failed to fetch ${filePath}: HTTP ${res.status}`);
        const content = await res.text();
        contentCache.set(filePath, content);
        return content;
    }

    // ── Ensure file is tracked ───────────────────────────────
    async function ensureTracked(filePath) {
        if (fileStore.has(filePath)) return fileStore.get(filePath);
        const content = await fetchContent(filePath);
        const entry = { original: content, modified: null, status: 'unchanged' };
        fileStore.set(filePath, entry);
        return entry;
    }

    // ── Edit a file ──────────────────────────────────────────
    async function editFile(filePath, newContent) {
        const entry = await ensureTracked(filePath);
        // If content matches original, mark unchanged
        if (newContent === entry.original) {
            entry.modified = null;
            entry.status = 'unchanged';
        } else {
            entry.modified = newContent;
            entry.status = 'edited';
        }
        _notifyChange();
    }

    // ── Delete a file (soft) ─────────────────────────────────
    async function deleteFile(filePath) {
        const entry = await ensureTracked(filePath);
        entry.status = 'deleted';
        _notifyChange();
    }

    // ── Restore a file ───────────────────────────────────────
    function restoreFile(filePath) {
        const entry = fileStore.get(filePath);
        if (!entry) return;
        entry.modified = null;
        entry.status = 'unchanged';
        _notifyChange();
    }

    // ── Get file status ──────────────────────────────────────
    function getFileStatus(filePath) {
        const entry = fileStore.get(filePath);
        return entry ? entry.status : 'unchanged';
    }

    // ── Get current content (edited or original) ─────────────
    function getCurrentContent(filePath) {
        const entry = fileStore.get(filePath);
        if (!entry) return null;
        if (entry.status === 'deleted') return null;
        return entry.modified !== null ? entry.modified : entry.original;
    }

    // ── Change summary ───────────────────────────────────────
    function getChangeSummary() {
        const edited = [];
        const deleted = [];
        const unchanged = [];
        fileStore.forEach((entry, path) => {
            if (entry.status === 'edited') edited.push(path);
            else if (entry.status === 'deleted') deleted.push(path);
            else unchanged.push(path);
        });
        return { edited, deleted, unchanged, total: edited.length + deleted.length };
    }

    // ── Has any changes? ─────────────────────────────────────
    function hasChanges() {
        for (const [, entry] of fileStore) {
            if (entry.status !== 'unchanged') return true;
        }
        return false;
    }

    // ── Reset all changes ────────────────────────────────────
    function resetAll() {
        fileStore.forEach(entry => {
            entry.modified = null;
            entry.status = 'unchanged';
        });
        _notifyChange();
    }

    // ── Download as ZIP ──────────────────────────────────────
    async function downloadZip() {
        if (typeof JSZip === 'undefined') {
            if (window.showToast) showToast('JSZip library not loaded. Cannot create ZIP.', 'warn');
            return;
        }

        const repo = window.mockRepoData;
        if (!repo || !repo.meta) {
            if (window.showToast) showToast('No repository loaded.', 'warn');
            return;
        }

        const repoName = repo.meta.repo || 'repo';
        const zip = new JSZip();
        const files = repo.files || [];

        if (window.showToast) showToast('Building ZIP file...', 'info');

        // Collect all files that should be in the ZIP
        let addedCount = 0;
        let skippedCount = 0;

        for (const file of files) {
            const status = getFileStatus(file.path);

            // Skip deleted files
            if (status === 'deleted') {
                skippedCount++;
                continue;
            }

            try {
                // Use edited content if available, otherwise fetch original
                let content;
                if (status === 'edited') {
                    content = getCurrentContent(file.path);
                } else {
                    content = await fetchContent(file.path);
                }

                if (content !== null) {
                    zip.file(file.path, content);
                    addedCount++;
                }
            } catch (err) {
                console.warn(`Skipping ${file.path}: ${err.message}`);
            }
        }

        try {
            const blob = await zip.generateAsync({
                type: 'blob',
                compression: 'DEFLATE',
                compressionOptions: { level: 6 }
            });

            // Trigger download
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${repoName}-modified.zip`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            const summary = getChangeSummary();
            if (window.showToast) {
                showToast(`✓ Downloaded ${repoName}-modified.zip — ${addedCount} files (${summary.edited.length} edited, ${skippedCount} removed)`, 'success', 5000);
            }

            // Track in history
            if (window.RepoHistory) {
                window.RepoHistory.trackRepo({
                    name: repo.meta.fullName,
                    url: repo.meta.url,
                    action: 'downloaded',
                    meta: {
                        description: repo.meta.description,
                        stars: repo.meta.stars,
                        branch: repo.meta.branch
                    }
                });
            }
        } catch (err) {
            if (window.showToast) showToast(`ZIP generation failed: ${err.message}`, 'warn');
        }
    }

    // ── Change notification system ───────────────────────────
    function onChange(callback) {
        onChangeCallbacks.push(callback);
    }

    function _notifyChange() {
        const summary = getChangeSummary();
        onChangeCallbacks.forEach(cb => {
            try { cb(summary); } catch (e) { console.error(e); }
        });
    }

    // ── Clear cache on repo switch ───────────────────────────
    function clearAll() {
        fileStore.clear();
        contentCache.clear();
        _notifyChange();
    }

    // ── Public API ───────────────────────────────────────────
    window.SandboxEditor = {
        fetchContent,
        ensureTracked,
        editFile,
        deleteFile,
        restoreFile,
        getFileStatus,
        getCurrentContent,
        getChangeSummary,
        hasChanges,
        resetAll,
        downloadZip,
        onChange,
        clearAll
    };
})();
