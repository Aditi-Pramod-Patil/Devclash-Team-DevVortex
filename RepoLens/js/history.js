// history.js — Repository History Tracking for Atlas/RepoLens

(function () {
    'use strict';

    const STORAGE_KEY = 'atlas_repo_history';
    const MAX_ITEMS = 50;

    // ─── Storage helpers ──────────────────────────────────────────────────────────

    function loadHistory() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    }

    function saveHistory(items) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
        } catch (e) {
            console.warn('Could not save history:', e);
        }
    }

    // ─── Public API ───────────────────────────────────────────────────────────────

    /**
     * Track an interaction with a repository.
     * @param {Object} opts
     * @param {string} opts.name   - e.g. "vercel/next.js"
     * @param {string} opts.url    - GitHub URL
     * @param {string} opts.action - "viewed" | "edited" | "downloaded"
     * @param {Object} [opts.meta] - Optional repo metadata (stars, description, branch)
     */
    function trackRepo({ name, url, action = 'viewed', meta = {} }) {
        if (!name || !url) return;

        let items = loadHistory();

        // Check for duplicate — if repo URL matches, update timestamp instead
        const existingIdx = items.findIndex(
            item => item.url.replace(/\/$/, '') === url.replace(/\/$/, '')
        );

        const entry = {
            id: existingIdx >= 0 ? items[existingIdx].id : crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2),
            name,
            url,
            action,
            timestamp: new Date().toISOString(),
            meta: {
                ...((existingIdx >= 0 && items[existingIdx].meta) || {}),
                ...meta
            }
        };

        if (existingIdx >= 0) {
            items.splice(existingIdx, 1); // Remove old entry
        }

        // Prepend new entry (most recent first)
        items.unshift(entry);

        // Enforce limit
        if (items.length > MAX_ITEMS) {
            items = items.slice(0, MAX_ITEMS);
        }

        saveHistory(items);
        renderHistory(); // Live-update if the view is visible
    }

    /**
     * Remove a single history item by ID.
     */
    function removeItem(id) {
        let items = loadHistory();
        items = items.filter(item => item.id !== id);
        saveHistory(items);
        renderHistory();
    }

    /**
     * Clear all history.
     */
    function clearHistory() {
        saveHistory([]);
        renderHistory();
    }

    /**
     * Get all history items.
     */
    function getHistory() {
        return loadHistory();
    }

    // ─── Time formatting ──────────────────────────────────────────────────────────

    function timeAgo(isoString) {
        const diff = Date.now() - new Date(isoString).getTime();
        const s = Math.floor(diff / 1000);
        if (s < 60)    return 'just now';
        const m = Math.floor(s / 60);
        if (m < 60)    return `${m}m ago`;
        const h = Math.floor(m / 60);
        if (h < 24)    return `${h}h ago`;
        const d = Math.floor(h / 24);
        if (d < 7)     return `${d}d ago`;
        const w = Math.floor(d / 7);
        if (w < 5)     return `${w}w ago`;
        return new Date(isoString).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }

    function formatDate(isoString) {
        return new Date(isoString).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
        });
    }

    // ─── Action icon & color helpers ──────────────────────────────────────────────

    function actionMeta(action) {
        switch (action) {
            case 'viewed':
                return { icon: 'eye', color: 'var(--cyan)', label: 'Viewed', bgColor: 'rgba(0,212,255,0.1)', borderColor: 'rgba(0,212,255,0.25)' };
            case 'edited':
                return { icon: 'pencil', color: 'var(--purple)', label: 'Edited', bgColor: 'rgba(124,58,237,0.1)', borderColor: 'rgba(124,58,237,0.25)' };
            case 'downloaded':
                return { icon: 'download', color: 'var(--green)', label: 'Downloaded', bgColor: 'rgba(0,255,136,0.1)', borderColor: 'rgba(0,255,136,0.25)' };
            default:
                return { icon: 'clock', color: 'var(--text-muted)', label: action, bgColor: 'rgba(255,255,255,0.05)', borderColor: 'rgba(255,255,255,0.1)' };
        }
    }

    // ─── Render the history view ──────────────────────────────────────────────────

    function renderHistory() {
        const container = document.getElementById('history-list');
        const emptyState = document.getElementById('history-empty-state');
        const clearBtn = document.getElementById('btn-clear-history');
        const countEl = document.getElementById('history-count');

        if (!container) return; // View not in DOM yet

        const items = loadHistory();

        // Show/hide empty state
        if (items.length === 0) {
            container.innerHTML = '';
            if (emptyState) emptyState.classList.remove('hidden');
            if (clearBtn) clearBtn.style.display = 'none';
            if (countEl) countEl.textContent = '0 repositories';
            return;
        }

        if (emptyState) emptyState.classList.add('hidden');
        if (clearBtn) clearBtn.style.display = '';
        if (countEl) countEl.textContent = `${items.length} repositor${items.length === 1 ? 'y' : 'ies'}`;

        // Group by date
        const today = new Date();
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);

        const groups = { today: [], yesterday: [], earlier: [] };
        items.forEach(item => {
            const d = new Date(item.timestamp);
            if (d.toDateString() === today.toDateString()) groups.today.push(item);
            else if (d.toDateString() === yesterday.toDateString()) groups.yesterday.push(item);
            else groups.earlier.push(item);
        });

        let html = '';

        function renderGroup(label, groupItems) {
            if (groupItems.length === 0) return '';
            let out = `<div class="history-group">`;
            out += `<div class="history-group-label">${label}</div>`;
            groupItems.forEach((item, i) => {
                const am = actionMeta(item.action);
                const shortUrl = item.url.replace(/^https?:\/\//, '').replace(/\/$/, '');
                const desc = item.meta?.description || '';
                const stars = item.meta?.stars;
                out += `
                <div class="history-card" data-id="${item.id}" data-url="${item.url}" data-name="${item.name}" style="animation-delay:${i * 40}ms">
                    <div class="history-card-left">
                        <div class="history-action-icon" style="background:${am.bgColor};border-color:${am.borderColor}">
                            <i data-lucide="${am.icon}" style="width:16px;height:16px;color:${am.color}"></i>
                        </div>
                        <div class="history-card-info">
                            <div class="history-card-name">${item.name}</div>
                            <div class="history-card-url">${shortUrl}</div>
                            ${desc ? `<div class="history-card-desc">${desc}</div>` : ''}
                        </div>
                    </div>
                    <div class="history-card-right">
                        <div class="history-card-meta">
                            ${stars !== undefined ? `<span class="history-stars"><i data-lucide="star" style="width:11px;height:11px;"></i> ${typeof stars === 'number' ? stars.toLocaleString() : stars}</span>` : ''}
                            <span class="history-action-chip" style="background:${am.bgColor};border-color:${am.borderColor};color:${am.color}">${am.label}</span>
                        </div>
                        <div class="history-card-time" title="${formatDate(item.timestamp)}">${timeAgo(item.timestamp)}</div>
                        <button class="history-delete-btn" data-delete-id="${item.id}" title="Remove from history">
                            <i data-lucide="x" style="width:13px;height:13px;"></i>
                        </button>
                    </div>
                </div>`;
            });
            out += `</div>`;
            return out;
        }

        html += renderGroup('Today', groups.today);
        html += renderGroup('Yesterday', groups.yesterday);
        html += renderGroup('Earlier', groups.earlier);

        container.innerHTML = html;

        // Re-create Lucide icons inside the rendered HTML
        if (window.lucide) lucide.createIcons({ el: container });

        // ── Bind click handlers ────────────────────────────────────────────
        container.querySelectorAll('.history-card').forEach(card => {
            card.addEventListener('click', (e) => {
                // Ignore if clicking delete button
                if (e.target.closest('.history-delete-btn')) return;
                const repoName = card.dataset.name;
                if (repoName && window.historyOpenRepo) {
                    window.historyOpenRepo(repoName);
                }
            });
        });

        container.querySelectorAll('.history-delete-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = btn.dataset.deleteId;
                const card = btn.closest('.history-card');
                // Animate out
                card.style.animation = 'historySlideOut 0.25s ease forwards';
                card.addEventListener('animationend', () => {
                    removeItem(id);
                }, { once: true });
            });
        });
    }

    // ─── Expose globally ──────────────────────────────────────────────────────────

    window.RepoHistory = {
        trackRepo,
        removeItem,
        clearHistory,
        getHistory,
        renderHistory
    };

})();
