// ─── codeviewer.js — Fetch file code from GitHub + AI hover + Sandbox editing ──

(function () {
    const SUPABASE_URL = 'https://xfzrdrcbmdlklvxvsmer.supabase.co';
    const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhmenJkcmNibWRsa2x2eHZzbWVyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY0ODEwMTgsImV4cCI6MjA5MjA1NzAxOH0.jqeJkVijgDBSm3_wE-1Cw5Br6wFpxQYol_ZJccEJUIQ';

    let currentFilePath = '';
    let currentLines = [];
    let hoverTimeout = null;
    const explanationCache = {};
    let isEditMode = false;

    // ─── Lightweight syntax highlighter ──────────────────────────────────────
    function highlightLine(text) {
        const tokens = [];
        let remaining = text;

        while (remaining.length > 0) {
            let match;

            match = remaining.match(/^(\/\/.*|#.*)/);
            if (match) { tokens.push({ type: 'cm', text: match[0] }); remaining = remaining.slice(match[0].length); continue; }

            match = remaining.match(/^("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/);
            if (match) { tokens.push({ type: 'str', text: match[0] }); remaining = remaining.slice(match[0].length); continue; }

            match = remaining.match(/^(const|let|var|function|return|if|else|for|while|import|export|from|class|new|this|async|await|try|catch|throw|default|switch|case|break|continue|typeof|instanceof|in|of|def|self|True|False|None|print|lambda|yield|module|require)\b/);
            if (match) { tokens.push({ type: 'kw', text: match[0] }); remaining = remaining.slice(match[0].length); continue; }

            match = remaining.match(/^(\d+\.?\d*)/);
            if (match) { tokens.push({ type: 'num', text: match[0] }); remaining = remaining.slice(match[0].length); continue; }

            match = remaining.match(/^([a-zA-Z_]\w*)\s*(?=\()/);
            if (match) { tokens.push({ type: 'fn', text: match[0] }); remaining = remaining.slice(match[0].length); continue; }

            match = remaining.match(/^([a-zA-Z_]\w*)/);
            if (match) { tokens.push({ type: 'plain', text: match[0] }); remaining = remaining.slice(match[0].length); continue; }

            tokens.push({ type: 'plain', text: remaining[0] });
            remaining = remaining.slice(1);
        }

        return tokens.map(t => {
            const escaped = t.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            if (t.type === 'plain') return escaped;
            return `<span class="code-${t.type}">${escaped}</span>`;
        }).join('');
    }

    // ─── Get language label from extension ────────────────────────────────────
    function getLang(path) {
        const ext = path.split('.').pop().toLowerCase();
        const map = {
            js: 'JavaScript', ts: 'TypeScript', jsx: 'JSX', tsx: 'TSX',
            py: 'Python', rb: 'Ruby', go: 'Go', java: 'Java',
            json: 'JSON', yaml: 'YAML', yml: 'YAML', md: 'Markdown',
            css: 'CSS', html: 'HTML', vue: 'Vue', svelte: 'Svelte',
            rs: 'Rust', cpp: 'C++', c: 'C', cs: 'C#', php: 'PHP',
            swift: 'Swift', kt: 'Kotlin'
        };
        return map[ext] || ext.toUpperCase();
    }

    // ─── Fetch raw file content from GitHub ──────────────────────────────────
    async function fetchFileContent(owner, repo, branch, filePath) {
        const url = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Failed to fetch file: ${res.status}`);
        return res.text();
    }

    // ─── Render code into the viewer ─────────────────────────────────────────
    function renderCode(content, filePath) {
        const lines = content.split('\n');
        currentLines = lines;
        currentFilePath = filePath;

        const tbody = document.getElementById('code-lines');
        tbody.innerHTML = '';

        lines.forEach((line, i) => {
            const tr = document.createElement('tr');
            tr.dataset.lineNum = i + 1;
            tr.innerHTML = `
                <td class="line-num">${i + 1}</td>
                <td class="line-code">${highlightLine(line)}</td>
            `;

            tr.addEventListener('mouseenter', () => handleLineHover(i, line, filePath));
            tr.addEventListener('mouseleave', handleLineLeave);

            tbody.appendChild(tr);
        });

        // Update header
        document.getElementById('code-viewer-filename').textContent = filePath;
        document.getElementById('code-viewer-lang').textContent = getLang(filePath);
    }

    // ─── Handle hover on a line → show AI explanation ────────────────────────
    function handleLineHover(lineIndex, lineText, filePath) {
        if (isEditMode) return; // No hover tooltips in edit mode
        const trimmed = lineText.trim();
        if (trimmed.length < 4) return;

        clearTimeout(hoverTimeout);
        hoverTimeout = setTimeout(async () => {
            const tooltip = document.getElementById('code-hover-tooltip');
            const tooltipText = document.getElementById('code-hover-text');

            const cacheKey = `${filePath}:${lineIndex}`;
            if (explanationCache[cacheKey]) {
                tooltipText.textContent = explanationCache[cacheKey];
                tooltip.classList.remove('hidden');
                lucide.createIcons({ el: tooltip });
                return;
            }

            tooltipText.textContent = 'Analyzing this line...';
            tooltip.classList.remove('hidden');
            lucide.createIcons({ el: tooltip });

            try {
                const start = Math.max(0, lineIndex - 2);
                const end = Math.min(currentLines.length - 1, lineIndex + 2);
                const context = currentLines.slice(start, end + 1).join('\n');

                const res = await fetch(`${SUPABASE_URL}/functions/v1/chat`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
                    },
                    body: JSON.stringify({
                        query: `Explain this single line of code in ONE simple sentence (max 20 words) for a beginner. Be specific about what it does, not what it is.\n\nFile: ${filePath}\nLine ${lineIndex + 1}: ${trimmed}\n\nSurrounding context:\n${context}\n\nReply with ONLY the explanation, no quotes, no "This line..." prefix.`
                    })
                });

                const data = await res.json();
                const explanation = data.result || data.error || 'Could not generate explanation.';
                explanationCache[cacheKey] = explanation;
                tooltipText.textContent = explanation;
            } catch (err) {
                tooltipText.textContent = getLocalExplanation(trimmed);
                explanationCache[cacheKey] = tooltipText.textContent;
            }
        }, 600);
    }

    function handleLineLeave() {
        clearTimeout(hoverTimeout);
        const tooltip = document.getElementById('code-hover-tooltip');
        tooltip.classList.add('hidden');
    }

    // ─── Fallback local explanation for common patterns ───────────────────────
    function getLocalExplanation(line) {
        if (line.startsWith('import ') || line.startsWith('from '))     return 'Imports a module or specific exports from another file.';
        if (line.startsWith('export '))                                  return 'Makes this value/function available to other files.';
        if (line.match(/^(const|let|var)\s/))                           return 'Declares a variable to store a value.';
        if (line.match(/^(function|async function)\s/))                  return 'Defines a reusable block of code (function).';
        if (line.startsWith('if ') || line.startsWith('if('))           return 'Checks a condition and runs code only if it\'s true.';
        if (line.startsWith('return '))                                  return 'Sends a value back from this function to whoever called it.';
        if (line.startsWith('//') || line.startsWith('#'))               return 'A comment — a note for developers, ignored by the computer.';
        if (line.includes('=>'))                                         return 'Defines an arrow function (a concise way to write functions).';
        if (line.includes('.map('))                                      return 'Transforms each item in an array into something new.';
        if (line.includes('.filter('))                                   return 'Keeps only items that match a condition.';
        if (line.includes('.forEach('))                                  return 'Runs code once for each item in an array.';
        if (line.includes('await '))                                     return 'Waits for an async operation to finish before continuing.';
        if (line.includes('console.log'))                                return 'Prints a message to the developer console for debugging.';
        if (line.includes('addEventListener'))                           return 'Tells the browser to run code when a specific event occurs.';
        if (line.includes('fetch('))                                     return 'Sends a network request to a URL (like calling an API).';
        if (line === '{' || line === '}')                                return 'A block boundary — groups related code together.';
        return 'Hover for a moment and the AI will explain this line.';
    }

    // ─── Sandbox: Update status chip & button visibility ─────────────────────
    function updateSandboxUI(filePath) {
        const statusChip = document.getElementById('sandbox-status-chip');
        const btnEdit = document.getElementById('btn-sandbox-edit');
        const btnDelete = document.getElementById('btn-sandbox-delete');
        const btnRestore = document.getElementById('btn-sandbox-restore');

        if (!window.SandboxEditor || !statusChip) return;

        const status = window.SandboxEditor.getFileStatus(filePath);

        // Reset
        statusChip.classList.add('hidden');
        statusChip.classList.remove('sandbox-status-edited', 'sandbox-status-deleted');
        btnRestore.classList.add('hidden');
        btnEdit.classList.remove('hidden');
        btnDelete.classList.remove('hidden');

        if (status === 'edited') {
            statusChip.classList.remove('hidden');
            statusChip.classList.add('sandbox-status-edited');
            statusChip.textContent = 'EDITED';
            btnRestore.classList.remove('hidden');
        } else if (status === 'deleted') {
            statusChip.classList.remove('hidden');
            statusChip.classList.add('sandbox-status-deleted');
            statusChip.textContent = 'DELETED';
            btnEdit.classList.add('hidden');
            btnDelete.classList.add('hidden');
            btnRestore.classList.remove('hidden');
        }
    }

    // ─── Sandbox: Enter edit mode ────────────────────────────────────────────
    function enterEditMode() {
        if (!currentFilePath) return;

        isEditMode = true;
        const codeTable = document.getElementById('code-table');
        const editorWrap = document.getElementById('sandbox-editor-wrap');
        const textarea = document.getElementById('sandbox-textarea');
        const btnEdit = document.getElementById('btn-sandbox-edit');
        const btnDelete = document.getElementById('btn-sandbox-delete');
        const btnSave = document.getElementById('btn-sandbox-save');
        const btnCancel = document.getElementById('btn-sandbox-cancel');
        const tooltip = document.getElementById('code-hover-tooltip');

        // Hide read-only, show editor
        codeTable.style.display = 'none';
        editorWrap.style.display = 'block';
        tooltip.classList.add('hidden');

        // Populate textarea with current content
        if (window.SandboxEditor) {
            const currentContent = window.SandboxEditor.getCurrentContent(currentFilePath);
            if (currentContent !== null) {
                textarea.value = currentContent;
            } else {
                textarea.value = currentLines.join('\n');
            }
        } else {
            textarea.value = currentLines.join('\n');
        }

        // Toggle buttons
        btnEdit.classList.add('hidden');
        btnDelete.classList.add('hidden');
        btnSave.classList.remove('hidden');
        btnCancel.classList.remove('hidden');

        textarea.focus();
    }

    // ─── Sandbox: Exit edit mode ─────────────────────────────────────────────
    function exitEditMode(saveChanges) {
        isEditMode = false;
        const codeTable = document.getElementById('code-table');
        const editorWrap = document.getElementById('sandbox-editor-wrap');
        const textarea = document.getElementById('sandbox-textarea');
        const btnEdit = document.getElementById('btn-sandbox-edit');
        const btnDelete = document.getElementById('btn-sandbox-delete');
        const btnSave = document.getElementById('btn-sandbox-save');
        const btnCancel = document.getElementById('btn-sandbox-cancel');

        if (saveChanges && window.SandboxEditor) {
            const newContent = textarea.value;
            window.SandboxEditor.editFile(currentFilePath, newContent);

            // Re-render code with new content
            renderCode(newContent, currentFilePath);

            if (window.showToast) showToast('Changes saved to sandbox.', 'success', 2500);

            // Track edit in history
            if (window.RepoHistory && window.mockRepoData && window.mockRepoData.meta) {
                window.RepoHistory.trackRepo({
                    name: window.mockRepoData.meta.fullName,
                    url: window.mockRepoData.meta.url,
                    action: 'edited',
                    meta: {
                        description: window.mockRepoData.meta.description,
                        stars: window.mockRepoData.meta.stars,
                        branch: window.mockRepoData.meta.branch
                    }
                });
            }
        }

        // Show read-only, hide editor
        codeTable.style.display = '';
        editorWrap.style.display = 'none';

        // Toggle buttons
        btnEdit.classList.remove('hidden');
        btnDelete.classList.remove('hidden');
        btnSave.classList.add('hidden');
        btnCancel.classList.add('hidden');

        updateSandboxUI(currentFilePath);
        if (window.updateSandboxTreeIndicators) window.updateSandboxTreeIndicators();
    }

    // ─── Public API: open code viewer for a file ─────────────────────────────
    window.openCodeViewer = async function (filePath) {
        const panel = document.getElementById('panel-code-viewer');
        const loading = document.getElementById('code-viewer-loading');
        const body = document.getElementById('code-viewer-body');

        if (!panel) return;

        // Exit edit mode if switching files
        if (isEditMode) exitEditMode(false);

        // Show panel, show loading
        panel.classList.remove('hidden');
        loading.classList.remove('hidden');
        body.style.display = 'none';
        document.getElementById('code-lines').innerHTML = '';
        document.getElementById('code-hover-tooltip').classList.add('hidden');
        lucide.createIcons({ el: panel });

        try {
            const repoData = window.mockRepoData;
            if (!repoData || !repoData.meta) throw new Error('No repo loaded');

            // Check if file is deleted in sandbox
            if (window.SandboxEditor) {
                const status = window.SandboxEditor.getFileStatus(filePath);
                if (status === 'deleted') {
                    loading.classList.add('hidden');
                    body.style.display = 'block';
                    currentFilePath = filePath;
                    document.getElementById('code-viewer-filename').textContent = filePath;
                    document.getElementById('code-viewer-lang').textContent = getLang(filePath);
                    document.getElementById('code-lines').innerHTML = `
                        <tr><td class="line-num" style="color:var(--red);">!</td><td class="line-code" style="color:var(--red);opacity:0.7;">This file has been deleted from your sandbox copy.</td></tr>
                        <tr><td class="line-num"></td><td class="line-code" style="color:var(--text-muted);font-size:11px;">Click "Restore" to bring it back.</td></tr>
                    `;
                    updateSandboxUI(filePath);
                    return;
                }

                // Use edited content if available
                const currentContent = window.SandboxEditor.getCurrentContent(filePath);
                if (currentContent !== null) {
                    renderCode(currentContent, filePath);
                    loading.classList.add('hidden');
                    body.style.display = 'block';
                    updateSandboxUI(filePath);
                    return;
                }
            }

            const { owner, repo, branch } = repoData.meta;
            const content = await fetchFileContent(owner, repo, branch, filePath);

            // Cache in sandbox editor
            if (window.SandboxEditor) {
                await window.SandboxEditor.ensureTracked(filePath);
            }

            renderCode(content, filePath);

            loading.classList.add('hidden');
            body.style.display = 'block';
            updateSandboxUI(filePath);
        } catch (err) {
            loading.classList.add('hidden');
            body.style.display = 'block';
            document.getElementById('code-lines').innerHTML = `
                <tr><td class="line-num">!</td><td class="line-code" style="color:var(--red);">Error: ${err.message}</td></tr>
            `;
        }
    };

    // ─── Close button + sandbox button wiring ────────────────────────────────
    document.addEventListener('DOMContentLoaded', () => {
        const btnClose = document.getElementById('btn-close-code');
        if (btnClose) {
            btnClose.addEventListener('click', () => {
                if (isEditMode) exitEditMode(false);
                document.getElementById('panel-code-viewer').classList.add('hidden');
            });
        }

        // ── Sandbox Edit button ──
        const btnEdit = document.getElementById('btn-sandbox-edit');
        if (btnEdit) {
            btnEdit.addEventListener('click', () => {
                if (!currentFilePath) {
                    if (window.showToast) showToast('No file is open.', 'warn');
                    return;
                }
                enterEditMode();
            });
        }

        // ── Sandbox Save button ──
        const btnSave = document.getElementById('btn-sandbox-save');
        if (btnSave) {
            btnSave.addEventListener('click', () => exitEditMode(true));
        }

        // ── Sandbox Cancel button ──
        const btnCancelEdit = document.getElementById('btn-sandbox-cancel');
        if (btnCancelEdit) {
            btnCancelEdit.addEventListener('click', () => exitEditMode(false));
        }

        // ── Sandbox Delete button → open confirmation modal ──
        const btnDelete = document.getElementById('btn-sandbox-delete');
        if (btnDelete) {
            btnDelete.addEventListener('click', () => {
                if (!currentFilePath) return;
                const overlay = document.getElementById('sandbox-confirm-overlay');
                const filenameEl = document.getElementById('sandbox-confirm-filename');
                if (overlay && filenameEl) {
                    filenameEl.textContent = currentFilePath;
                    overlay.dataset.filePath = currentFilePath;
                    overlay.classList.remove('hidden');
                    lucide.createIcons({ el: overlay });
                }
            });
        }

        // ── Sandbox Delete Confirm ──
        const btnConfirmDelete = document.getElementById('btn-sandbox-confirm-delete');
        if (btnConfirmDelete) {
            btnConfirmDelete.addEventListener('click', async () => {
                const overlay = document.getElementById('sandbox-confirm-overlay');
                const filePath = overlay.dataset.filePath;
                overlay.classList.add('hidden');

                if (filePath && window.SandboxEditor) {
                    await window.SandboxEditor.deleteFile(filePath);
                    if (window.showToast) showToast(`"${filePath.split('/').pop()}" marked for deletion.`, 'info', 3000);

                    // Re-open the file viewer to show the deleted state
                    window.openCodeViewer(filePath);
                    if (window.updateSandboxTreeIndicators) window.updateSandboxTreeIndicators();
                }
            });
        }

        // ── Sandbox Delete Cancel ──
        const btnConfirmCancel = document.getElementById('btn-sandbox-confirm-cancel');
        if (btnConfirmCancel) {
            btnConfirmCancel.addEventListener('click', () => {
                document.getElementById('sandbox-confirm-overlay').classList.add('hidden');
            });
        }

        // ── Click on overlay to close ──
        const confirmOverlay = document.getElementById('sandbox-confirm-overlay');
        if (confirmOverlay) {
            confirmOverlay.addEventListener('click', (e) => {
                if (e.target === confirmOverlay) confirmOverlay.classList.add('hidden');
            });
        }

        // ── Sandbox Restore button ──
        const btnRestore = document.getElementById('btn-sandbox-restore');
        if (btnRestore) {
            btnRestore.addEventListener('click', () => {
                if (!currentFilePath || !window.SandboxEditor) return;
                window.SandboxEditor.restoreFile(currentFilePath);
                if (window.showToast) showToast(`"${currentFilePath.split('/').pop()}" restored to original.`, 'success', 2500);
                window.openCodeViewer(currentFilePath);
                if (window.updateSandboxTreeIndicators) window.updateSandboxTreeIndicators();
            });
        }

        // ── Sandbox Download button ──
        const btnDownload = document.getElementById('btn-sandbox-download');
        if (btnDownload) {
            btnDownload.addEventListener('click', () => {
                if (window.SandboxEditor) window.SandboxEditor.downloadZip();
            });
        }

        // ── Sandbox Reset button → confirmation ──
        const btnReset = document.getElementById('btn-sandbox-reset');
        if (btnReset) {
            btnReset.addEventListener('click', () => {
                const overlay = document.getElementById('sandbox-reset-overlay');
                if (overlay) {
                    overlay.classList.remove('hidden');
                    lucide.createIcons({ el: overlay });
                }
            });
        }

        // ── Sandbox Reset Confirm ──
        const btnResetConfirm = document.getElementById('btn-sandbox-reset-confirm');
        if (btnResetConfirm) {
            btnResetConfirm.addEventListener('click', () => {
                document.getElementById('sandbox-reset-overlay').classList.add('hidden');
                if (window.SandboxEditor) {
                    window.SandboxEditor.resetAll();
                    if (window.showToast) showToast('All changes reverted to original.', 'success', 3000);
                    // Re-open current file
                    if (currentFilePath) window.openCodeViewer(currentFilePath);
                    if (window.updateSandboxTreeIndicators) window.updateSandboxTreeIndicators();
                }
            });
        }

        // ── Sandbox Reset Cancel ──
        const btnResetCancel = document.getElementById('btn-sandbox-reset-cancel');
        if (btnResetCancel) {
            btnResetCancel.addEventListener('click', () => {
                document.getElementById('sandbox-reset-overlay').classList.add('hidden');
            });
        }

        // ── Close reset overlay on backdrop click ──
        const resetOverlay = document.getElementById('sandbox-reset-overlay');
        if (resetOverlay) {
            resetOverlay.addEventListener('click', (e) => {
                if (e.target === resetOverlay) resetOverlay.classList.add('hidden');
            });
        }

        // ── Handle Tab key in textarea (insert tab instead of changing focus) ──
        const textarea = document.getElementById('sandbox-textarea');
        if (textarea) {
            textarea.addEventListener('keydown', (e) => {
                if (e.key === 'Tab') {
                    e.preventDefault();
                    const start = textarea.selectionStart;
                    const end = textarea.selectionEnd;
                    textarea.value = textarea.value.substring(0, start) + '    ' + textarea.value.substring(end);
                    textarea.selectionStart = textarea.selectionEnd = start + 4;
                }
                // Ctrl+S to save
                if ((e.ctrlKey || e.metaKey) && e.key === 's') {
                    e.preventDefault();
                    exitEditMode(true);
                }
            });
        }

        // ── Sandbox Action Bar — update on changes ──
        if (window.SandboxEditor) {
            window.SandboxEditor.onChange((summary) => {
                const bar = document.getElementById('sandbox-action-bar');
                const changeText = document.getElementById('sandbox-change-text');
                if (!bar || !changeText) return;

                if (summary.total > 0) {
                    bar.classList.add('visible');
                    const parts = [];
                    if (summary.edited.length > 0) parts.push(`${summary.edited.length} edited`);
                    if (summary.deleted.length > 0) parts.push(`${summary.deleted.length} deleted`);
                    changeText.innerHTML = `<span class="sandbox-change-count">${summary.total}</span> ${parts.join(' · ')}`;
                } else {
                    bar.classList.remove('visible');
                }
            });
        }

        // "Start Walkthrough" button in code viewer header
        const btnWalkthrough = document.getElementById('btn-start-walkthrough');
        if (btnWalkthrough) {
            btnWalkthrough.addEventListener('click', () => {
                if (currentFilePath && currentLines.length > 0 && window.SlideWalkthrough) {
                    window.SlideWalkthrough.open(currentFilePath, currentLines.join('\n'));
                }
            });
        }
    });
})();
