// impactAnalysis.js — Full Impact Analysis Engine + Modal UI
(function () {
    'use strict';

    // ── Cache ────────────────────────────────────────────────
    const analysisCache = new Map();
    let currentFileId = null;
    let miniGraphAnim = null;

    // ── Reason generators ────────────────────────────────────
    function getImportReason(src, tgt) {
        const name = tgt.split('/').pop();
        if (tgt.includes('auth')) return `Auth module "${name}" is imported here`;
        if (tgt.includes('util') || tgt.includes('helper')) return `Utility "${name}" is used here`;
        if (tgt.includes('config') || tgt.includes('constant')) return `Configuration from "${name}" is consumed`;
        if (tgt.includes('component')) return `Component "${name}" is rendered here`;
        if (tgt.includes('api') || tgt.includes('route')) return `API handler "${name}" is called`;
        if (tgt.includes('model') || tgt.includes('schema')) return `Data model "${name}" is referenced`;
        return `Module "${name}" is imported here`;
    }

    function getDependentReason(src, tgt) {
        const name = src.split('/').pop();
        if (src.includes('auth')) return `Depends on auth logic from this file`;
        if (src.includes('util')) return `Uses utility functions exported here`;
        if (src.includes('config')) return `Reads configuration values defined here`;
        if (src.includes('component')) return `Renders with data from this file`;
        if (src.includes('api')) return `API "${name}" consumes exports from here`;
        return `"${name}" imports from this file`;
    }

    // ── Self-analysis (lines, functions, risk) ───────────────
    function analyzeSelf(fileId, data) {
        const file = data.files.find(f => f.id === fileId);
        if (!file) return null;

        const edges = data.edges || [];
        const imports = edges.filter(e => e.source === fileId);
        const dependents = edges.filter(e => e.target === fileId);
        const totalDeps = imports.length + dependents.length;

        // Estimate lines & functions from file size
        const sizeBytes = file.sizeBytes || 2000;
        const estLines = Math.max(20, Math.round(sizeBytes / 25));
        const estFunctions = Math.max(1, Math.round(estLines / 18));

        // Breakpoints = places where changes could cascade
        const breakpoints = [];
        if (imports.length > 0) breakpoints.push(`${imports.length} import statement(s)`);
        if (dependents.length > 2) breakpoints.push(`${dependents.length} dependent files`);
        if (file.complexity === 'critical' || file.complexity === 'high')
            breakpoints.push('High cyclomatic complexity');
        if (file.type === 'entry') breakpoints.push('Application entry point');
        if (file.path.includes('middleware')) breakpoints.push('Request pipeline middleware');

        // Risk level
        let risk = 'Low';
        let riskScore = 0;
        riskScore += totalDeps * 8;
        riskScore += ({ critical: 40, high: 25, med: 12, low: 0 }[file.complexity] || 0);
        riskScore += file.type === 'entry' ? 20 : 0;
        riskScore += file.type === 'core' ? 10 : 0;
        if (riskScore >= 60) risk = 'High';
        else if (riskScore >= 30) risk = 'Medium';

        return {
            lines: estLines,
            functions: estFunctions,
            breakpoints,
            risk,
            riskScore: Math.min(100, riskScore),
            complexity: file.complexity,
            type: file.type
        };
    }

    // ── Full impact analysis with reasons ─────────────────────
    function analyzeImpact(fileId) {
        if (analysisCache.has(fileId)) return analysisCache.get(fileId);

        const data = window.mockRepoData;
        if (!data || !data.files) return null;

        const edges = data.edges || [];
        const files = data.files;

        // Build adjacency
        const dependedBy = {};
        const dependsOn = {};
        files.forEach(f => { dependedBy[f.id] = []; dependsOn[f.id] = []; });
        edges.forEach(e => {
            if (dependedBy[e.target]) dependedBy[e.target].push(e.source);
            if (dependsOn[e.source]) dependsOn[e.source].push(e.target);
        });

        // Direct dependencies (this file imports)
        const directDeps = (dependsOn[fileId] || []).map(id => ({
            id,
            type: 'direct',
            reason: getImportReason(fileId, id)
        }));

        // Direct dependents (files that import this file)
        const directDependents = (dependedBy[fileId] || []).map(id => ({
            id,
            type: 'direct',
            reason: getDependentReason(id, fileId)
        }));

        // BFS for indirect (transitive) impact
        const visited = new Set([fileId]);
        const queue = [...(dependedBy[fileId] || [])];
        const indirectImpact = [];
        const directDependentIds = new Set(queue);
        queue.forEach(id => visited.add(id));

        const bfsQueue = [];
        queue.forEach(id => {
            (dependedBy[id] || []).forEach(dep => {
                if (!visited.has(dep)) bfsQueue.push(dep);
            });
        });

        while (bfsQueue.length > 0) {
            const curr = bfsQueue.shift();
            if (visited.has(curr)) continue;
            visited.add(curr);
            indirectImpact.push({
                id: curr,
                type: 'indirect',
                reason: `Transitively affected via dependency chain`
            });
            (dependedBy[curr] || []).forEach(dep => {
                if (!visited.has(dep)) bfsQueue.push(dep);
            });
        }

        const totalAffected = directDeps.length + directDependents.length + indirectImpact.length;
        let impactLevel = 'LOW';
        if (totalAffected >= 6) impactLevel = 'CRITICAL';
        else if (totalAffected >= 4) impactLevel = 'HIGH';
        else if (totalAffected >= 2) impactLevel = 'MEDIUM';

        const selfAnalysis = analyzeSelf(fileId, data);

        const result = {
            fileId,
            directDeps,
            directDependents,
            indirectImpact,
            totalAffected,
            impactLevel,
            selfAnalysis,
            timestamp: Date.now()
        };

        analysisCache.set(fileId, result);
        return result;
    }

    // ── Invalidate cache for a file ──────────────────────────
    function invalidateCache(fileId) {
        analysisCache.delete(fileId);
    }

    // ── Open Modal ───────────────────────────────────────────
    function openModal(fileId) {
        currentFileId = fileId;
        const result = analyzeImpact(fileId);
        if (!result) return;

        const overlay = document.getElementById('impact-modal-overlay');
        if (!overlay) return;

        const data = window.mockRepoData;
        const file = data.files.find(f => f.id === fileId);
        const fileName = file ? file.path : fileId;
        const shortName = fileName.split('/').pop();

        // Header
        document.getElementById('impact-modal-filename').textContent = fileName;

        // Summary stats
        document.getElementById('ia-total-count').textContent = result.totalAffected;
        document.getElementById('ia-direct-count').textContent = result.directDependents.length;
        document.getElementById('ia-indirect-count').textContent = result.indirectImpact.length;

        const levelBadge = document.getElementById('ia-level-badge');
        levelBadge.textContent = result.impactLevel;
        levelBadge.className = 'ia-level-badge ia-level-' + result.impactLevel.toLowerCase();

        // Self-analysis
        const self = result.selfAnalysis;
        if (self) {
            document.getElementById('ia-self-lines').textContent = `~${self.lines} lines`;
            document.getElementById('ia-self-functions').textContent = `~${self.functions} functions`;
            document.getElementById('ia-self-risk').textContent = self.risk;
            document.getElementById('ia-self-risk').className = 'ia-risk-val ia-risk-' + self.risk.toLowerCase();
            document.getElementById('ia-risk-bar-fill').style.width = self.riskScore + '%';

            const bpList = document.getElementById('ia-breakpoints');
            bpList.innerHTML = self.breakpoints.length
                ? self.breakpoints.map(b => `<li><i data-lucide="alert-circle" style="width:12px;height:12px;color:var(--yellow);flex-shrink:0;"></i> ${b}</li>`).join('')
                : '<li style="color:var(--text-muted)">No critical breakpoints detected</li>';
        }

        // Direct dependents list
        const directList = document.getElementById('ia-dep-direct-list');
        directList.innerHTML = result.directDependents.length
            ? result.directDependents.map(d => {
                const f = data.files.find(f2 => f2.id === d.id);
                const color = f ? getTypeColor(f.type) : '#94a3b8';
                const short = d.id.split('/').pop();
                return `<div class="ia-file-row" data-file="${d.id}">
                    <div class="ia-file-left"><span class="ia-dot" style="background:${color};box-shadow:0 0 6px ${color}"></span><span class="ia-file-name">${short}</span></div>
                    <span class="ia-file-reason">${d.reason}</span>
                    <span class="ia-badge ia-badge-strong">Strong</span>
                </div>`;
            }).join('')
            : '<div class="ia-empty">No direct dependents</div>';

        // Indirect impact list
        const indirectList = document.getElementById('ia-dep-indirect-list');
        indirectList.innerHTML = result.indirectImpact.length
            ? result.indirectImpact.map(d => {
                const f = data.files.find(f2 => f2.id === d.id);
                const color = f ? getTypeColor(f.type) : '#94a3b8';
                const short = d.id.split('/').pop();
                return `<div class="ia-file-row" data-file="${d.id}">
                    <div class="ia-file-left"><span class="ia-dot" style="background:${color};box-shadow:0 0 4px ${color}"></span><span class="ia-file-name">${short}</span></div>
                    <span class="ia-file-reason">${d.reason}</span>
                    <span class="ia-badge ia-badge-weak">Weak</span>
                </div>`;
            }).join('')
            : '<div class="ia-empty">No indirect impact</div>';

        // Direct deps list (what this file imports)
        const depsList = document.getElementById('ia-dep-imports-list');
        depsList.innerHTML = result.directDeps.length
            ? result.directDeps.map(d => {
                const f = data.files.find(f2 => f2.id === d.id);
                const color = f ? getTypeColor(f.type) : '#94a3b8';
                const short = d.id.split('/').pop();
                return `<div class="ia-file-row" data-file="${d.id}">
                    <div class="ia-file-left"><span class="ia-dot" style="background:${color};box-shadow:0 0 4px ${color}"></span><span class="ia-file-name">${short}</span></div>
                    <span class="ia-file-reason">${d.reason}</span>
                </div>`;
            }).join('')
            : '<div class="ia-empty">No imports</div>';

        // Click handlers on file rows
        overlay.querySelectorAll('.ia-file-row[data-file]').forEach(row => {
            row.addEventListener('click', () => {
                const targetId = row.dataset.file;
                closeModal();
                setTimeout(() => {
                    if (window.selectFile) window.selectFile(targetId);
                    if (window.graphEngine) window.graphEngine.selectNode(targetId);
                }, 200);
            });
        });

        // Show modal
        overlay.classList.remove('hidden');
        lucide.createIcons();
        drawMiniGraph(fileId, result);
    }

    function closeModal() {
        const overlay = document.getElementById('impact-modal-overlay');
        if (overlay) overlay.classList.add('hidden');
        if (miniGraphAnim) { cancelAnimationFrame(miniGraphAnim); miniGraphAnim = null; }
    }

    function getTypeColor(type) {
        return { entry: '#00ff88', core: '#00d4ff', utils: '#facc15', dead: '#ff3366', external: '#7c3aed' }[type] || '#94a3b8';
    }

    // ── Mini dependency graph in modal ───────────────────────
    function drawMiniGraph(fileId, result) {
        const canvas = document.getElementById('ia-graph-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const rect = canvas.parentElement.getBoundingClientRect();
        canvas.width = rect.width * window.devicePixelRatio;
        canvas.height = 280 * window.devicePixelRatio;
        canvas.style.width = rect.width + 'px';
        canvas.style.height = '280px';
        ctx.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);

        const w = rect.width;
        const h = 280;
        const cx = w / 2, cy = h / 2;
        const data = window.mockRepoData;

        // Build node positions
        const nodes = [];
        const centerFile = data.files.find(f => f.id === fileId);
        if (!centerFile) return;

        nodes.push({ id: fileId, x: cx, y: cy, color: getTypeColor(centerFile.type), isCenter: true, label: centerFile.name });

        const allRelated = [
            ...result.directDependents.map(d => ({ ...d, ring: 1 })),
            ...result.directDeps.map(d => ({ ...d, ring: 1 })),
            ...result.indirectImpact.map(d => ({ ...d, ring: 2 }))
        ];

        const seenIds = new Set([fileId]);
        const ring1 = allRelated.filter(d => d.ring === 1 && !seenIds.has(d.id));
        ring1.forEach(d => seenIds.add(d.id));
        const ring2 = allRelated.filter(d => d.ring === 2 && !seenIds.has(d.id));
        ring2.forEach(d => seenIds.add(d.id));

        const r1 = Math.min(110, w * 0.28);
        ring1.forEach((d, i) => {
            const angle = (i / Math.max(1, ring1.length)) * Math.PI * 2 - Math.PI / 2;
            const f = data.files.find(f2 => f2.id === d.id);
            nodes.push({ id: d.id, x: cx + Math.cos(angle) * r1, y: cy + Math.sin(angle) * r1 * 0.8, color: f ? getTypeColor(f.type) : '#94a3b8', label: d.id.split('/').pop() });
        });

        const r2 = Math.min(160, w * 0.42);
        ring2.forEach((d, i) => {
            const angle = (i / Math.max(1, ring2.length)) * Math.PI * 2;
            const f = data.files.find(f2 => f2.id === d.id);
            nodes.push({ id: d.id, x: cx + Math.cos(angle) * r2, y: cy + Math.sin(angle) * r2 * 0.7, color: f ? getTypeColor(f.type) : '#94a3b8', label: d.id.split('/').pop() });
        });

        const nodeMap = {};
        nodes.forEach(n => nodeMap[n.id] = n);

        // Edges to draw
        const edges = [];
        result.directDeps.forEach(d => { if (nodeMap[d.id]) edges.push({ from: fileId, to: d.id, strong: true }); });
        result.directDependents.forEach(d => { if (nodeMap[d.id]) edges.push({ from: d.id, to: fileId, strong: true }); });
        result.indirectImpact.forEach(d => { if (nodeMap[d.id]) edges.push({ from: fileId, to: d.id, strong: false }); });

        let dashOffset = 0;
        function render() {
            ctx.clearRect(0, 0, w, h);

            // Draw subtle grid
            ctx.fillStyle = 'rgba(255,255,255,0.02)';
            for (let x = 0; x < w; x += 24) for (let y = 0; y < h; y += 24) {
                ctx.beginPath(); ctx.arc(x, y, 0.6, 0, Math.PI * 2); ctx.fill();
            }

            dashOffset -= 0.3;

            // Draw edges
            edges.forEach(e => {
                const from = nodeMap[e.from], to = nodeMap[e.to];
                if (!from || !to) return;

                const grad = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
                if (e.strong) {
                    grad.addColorStop(0, from.color + 'aa');
                    grad.addColorStop(1, to.color + 'aa');
                    ctx.lineWidth = 2;
                    ctx.setLineDash([]);
                } else {
                    grad.addColorStop(0, 'rgba(255,255,255,0.12)');
                    grad.addColorStop(1, 'rgba(255,255,255,0.06)');
                    ctx.lineWidth = 1;
                    ctx.setLineDash([4, 4]);
                    ctx.lineDashOffset = dashOffset * 8;
                }
                ctx.strokeStyle = grad;
                ctx.beginPath();
                ctx.moveTo(from.x, from.y);
                ctx.lineTo(to.x, to.y);
                ctx.stroke();
                ctx.setLineDash([]);
            });

            // Draw nodes
            nodes.forEach(n => {
                const r = n.isCenter ? 20 : 10;
                // Glow
                ctx.beginPath();
                ctx.arc(n.x, n.y, r + 6, 0, Math.PI * 2);
                ctx.fillStyle = n.color + '18';
                ctx.fill();
                // Body
                ctx.beginPath();
                ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
                ctx.fillStyle = n.isCenter ? n.color + 'dd' : n.color + '55';
                ctx.fill();
                ctx.strokeStyle = n.color + '80';
                ctx.lineWidth = n.isCenter ? 2.5 : 1;
                ctx.stroke();
                // Label
                ctx.fillStyle = '#ffffffcc';
                ctx.font = `${n.isCenter ? 11 : 9}px 'JetBrains Mono', monospace`;
                ctx.textAlign = 'center';
                ctx.fillText(n.label, n.x, n.y + r + 14);
            });

            miniGraphAnim = requestAnimationFrame(render);
        }
        render();
    }

    // ── Tab switching inside modal ───────────────────────────
    function initTabs() {
        document.addEventListener('click', e => {
            const tab = e.target.closest('.ia-tab');
            if (!tab) return;
            const panel = tab.closest('.ia-modal');
            if (!panel) return;
            panel.querySelectorAll('.ia-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const target = tab.dataset.tab;
            panel.querySelectorAll('.ia-tab-content').forEach(c => c.classList.toggle('hidden', c.id !== target));
        });
    }

    // ── Init ─────────────────────────────────────────────────
    document.addEventListener('DOMContentLoaded', () => {
        initTabs();

        // Close modal
        document.addEventListener('click', e => {
            if (e.target.id === 'impact-modal-overlay') closeModal();
            if (e.target.closest('#ia-btn-close')) closeModal();
        });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

        // "Analyze Impact" button
        const btnAnalyze = document.getElementById('btn-analyze-impact');
        if (btnAnalyze) {
            btnAnalyze.addEventListener('click', () => {
                const filename = document.getElementById('detail-filename');
                if (!filename || !filename.textContent || filename.textContent === '—') {
                    if (window.showToast) showToast('Select a file first to analyze impact.', 'warn');
                    return;
                }
                const fileId = filename.textContent;
                openModal(fileId);
            });
        }
    });

    // ── Public API ───────────────────────────────────────────
    window.ImpactAnalysis = {
        analyze: analyzeImpact,
        openModal,
        closeModal,
        invalidateCache,
        clearCache: () => analysisCache.clear()
    };
})();
