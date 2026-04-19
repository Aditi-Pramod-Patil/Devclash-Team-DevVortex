// sidebar.js

document.addEventListener('DOMContentLoaded', () => {
    const data = window.mockRepoData;
    const treeContainer = document.getElementById('file-tree-container');
    const detailsEmpty = document.getElementById('details-empty');
    const detailsContent = document.getElementById('details-content');
    
    // Details Fields
    const dFilename = document.getElementById('detail-filename');
    const dSummary = document.getElementById('detail-summary');
    const dImpactCount = document.getElementById('detail-impact-count');
    const dImpactBar = document.getElementById('detail-impact-bar');
    const dComplexity = document.getElementById('detail-complexity');
    const dImports = document.getElementById('detail-imports');
    const dDependents = document.getElementById('detail-dependents');

    // ─── Sort order for Beginner mode (simple → complex) ────────────────────
    const typeOrder = { entry: 0, utils: 1, core: 2, dead: 3, external: 4 };
    const complexityOrder = { low: 0, med: 1, high: 2, critical: 3 };

    // Build the File Tree Map
    function buildTree() {
        const data = window.mockRepoData;
        treeContainer.innerHTML = '';

        // Sort files based on learning mode
        let sortedFiles = [...data.files];
        const isBeginner = window.LearningMode && window.LearningMode.isBeginner();

        if (isBeginner) {
            sortedFiles.sort((a, b) => {
                const typeA = typeOrder[a.type] ?? 99;
                const typeB = typeOrder[b.type] ?? 99;
                if (typeA !== typeB) return typeA - typeB;
                const compA = complexityOrder[a.complexity] ?? 99;
                const compB = complexityOrder[b.complexity] ?? 99;
                return compA - compB;
            });
        }

        sortedFiles.forEach(file => {
            const nodeEl = document.createElement('div');
            nodeEl.className = 'tree-node';
            nodeEl.dataset.id = file.id;
            
            // Apply sandbox indicators
            if (window.SandboxEditor) {
                const status = window.SandboxEditor.getFileStatus(file.path);
                if (status === 'edited') nodeEl.classList.add('sandbox-edited');
                else if (status === 'deleted') nodeEl.classList.add('sandbox-deleted');
            }

            // Icon color based on type
            let colorMap = {
                'entry': 'green',
                'core': 'cyan',
                'utils': 'yellow',
                'dead': 'red',
                'external': 'purple'
            };
            const dotColor = colorMap[file.type] || 'cyan';
            
            // basic indentation visual (just simulating depth roughly by folder)
            const depth = (file.path.match(/\//g) || []).length;
            const indent = '<span class="tree-indent"></span>'.repeat(depth);

            nodeEl.innerHTML = `
                ${indent}
                <span class="dot dot-${dotColor}" style="margin-right: 8px;"></span>
                ${file.name}
            `;
            
            nodeEl.addEventListener('click', () => {
                selectFile(file.id);
                // Also tell graph to select it
                if(window.graphEngine) window.graphEngine.selectNode(file.id);
            });

            treeContainer.appendChild(nodeEl);
        });
    }

    // ── Expose function to update sandbox tree indicators without full rebuild ──
    window.updateSandboxTreeIndicators = function () {
        const data = window.mockRepoData;
        if (!data || !window.SandboxEditor) return;

        document.querySelectorAll('.tree-node').forEach(node => {
            const fileId = node.dataset.id;
            const file = data.files.find(f => f.id === fileId);
            if (!file) return;

            const status = window.SandboxEditor.getFileStatus(file.path);
            node.classList.remove('sandbox-edited', 'sandbox-deleted');
            if (status === 'edited') node.classList.add('sandbox-edited');
            else if (status === 'deleted') node.classList.add('sandbox-deleted');
        });
    };

    // Update Details Panel
    window.selectFile = function(fileId) {
        const data = window.mockRepoData;
        // Highlight in tree
        document.querySelectorAll('.tree-node').forEach(n => n.classList.remove('active'));
        const activeNode = document.querySelector(`.tree-node[data-id="${fileId}"]`);
        if(activeNode) activeNode.classList.add('active');

        const file = data.files.find(f => f.id === fileId);
        if(!file) return;

        // Notify learning mode state
        if (window.LearningMode) {
            window.LearningMode.setCurrentFile(file.path);
        }

        detailsEmpty.classList.add('hidden');
        detailsContent.classList.remove('hidden');

        dFilename.textContent = file.path;
        
        const details = data.details[file.id];
        if (dSummary) dSummary.textContent = details ? details.summary : "No AI summary available for this file.";
        
        dImpactCount.textContent = file.impact;
        dImpactBar.style.width = file.impact + '%';

        // Complexity chip
        dComplexity.className = 'chip'; // reset
        if(file.complexity === 'low') { dComplexity.classList.add('chip-safe'); dComplexity.textContent = 'LOW'; }
        if(file.complexity === 'med') { dComplexity.classList.add('chip-warning'); dComplexity.textContent = 'MEDIUM'; }
        if(file.complexity === 'high') { dComplexity.classList.add('chip-danger'); dComplexity.textContent = 'HIGH'; }
        if(file.complexity === 'critical') { dComplexity.classList.add('chip-critical'); dComplexity.textContent = 'CRITICAL'; }

        // Suggestions
        const optSuggestion = document.querySelector('.opt-suggestion');
        if(details && details.suggestion) {
            optSuggestion.classList.remove('hidden');
            optSuggestion.querySelector('span').textContent = details.suggestion;
        } else {
            optSuggestion.classList.add('hidden');
        }

        // Deps
        const imports = data.edges.filter(e => e.source === file.id).map(e => e.target);
        const dependents = data.edges.filter(e => e.target === file.id).map(e => e.source);

        dImports.parentElement.querySelector('.count').textContent = imports.length;
        dDependents.parentElement.querySelector('.count').textContent = dependents.length;

        dImports.innerHTML = imports.length ? imports.map(i => `<li>${i}</li>`).join('') : '<li class="text-muted">No imports</li>';
        dDependents.innerHTML = dependents.length ? dependents.map(i => `<li>${i}</li>`).join('') : '<li class="text-muted">No dependents</li>';

        // Show/hide the Remove Dead File button
        const btnRemove = document.getElementById('btn-remove-dead');
        if (btnRemove) {
            if (file.type === 'dead') {
                btnRemove.classList.remove('hidden');
                btnRemove.dataset.fileId = fileId;
            } else {
                btnRemove.classList.add('hidden');
            }
            lucide.createIcons({ el: btnRemove });
        }

        // ── Impact Analysis Panel ─────────────────────────────
        const impactData = (data.impact_analysis || []).find(ia => ia.file === fileId);
        const impactBadge = document.getElementById('impact-level-badge');
        const impactSummary = document.getElementById('impact-summary-text');
        const impactDirect = document.getElementById('impact-direct-list');
        const impactIndirect = document.getElementById('impact-indirect-list');
        const impactTotal = document.getElementById('impact-total');

        if (impactBadge && impactData) {
            const level = impactData.impact.impact_level;
            impactBadge.textContent = level;
            impactBadge.className = 'impact-level-badge impact-' + level.toLowerCase();
            impactSummary.textContent = impactData.summary || '';

            // Color map for dependency chips
            const chipColorMap = { entry: '#00ff88', core: '#00d4ff', utils: '#facc15', dead: '#ff3366', external: '#7c3aed' };

            // Direct deps
            const directFiles = impactData.impact.direct || [];
            impactDirect.innerHTML = directFiles.length
                ? directFiles.map(d => {
                    const f = data.files.find(f2 => f2.id === d);
                    const color = f ? (chipColorMap[f.type] || '#94a3b8') : '#94a3b8';
                    const shortName = d.split('/').pop();
                    return `<span class="impact-chain-chip" data-file="${d}"><span class="chain-dot" style="background:${color};box-shadow:0 0 4px ${color};"></span>${shortName}</span>`;
                }).join('')
                : '<span class="small-text text-muted">None</span>';

            // Indirect deps
            const indirectFiles = impactData.impact.indirect || [];
            impactIndirect.innerHTML = indirectFiles.length
                ? indirectFiles.map(d => {
                    const f = data.files.find(f2 => f2.id === d);
                    const color = f ? (chipColorMap[f.type] || '#94a3b8') : '#94a3b8';
                    const shortName = d.split('/').pop();
                    return `<span class="impact-chain-chip" data-file="${d}"><span class="chain-dot" style="background:${color};box-shadow:0 0 4px ${color};"></span>${shortName}</span>`;
                }).join('')
                : '<span class="small-text text-muted">None</span>';

            impactTotal.innerHTML = `Total affected: <strong>${impactData.impact.total_affected_files}</strong> file${impactData.impact.total_affected_files !== 1 ? 's' : ''}`;

            // Click on chips to navigate
            document.querySelectorAll('.impact-chain-chip[data-file]').forEach(chip => {
                chip.addEventListener('click', () => {
                    const targetId = chip.dataset.file;
                    if (window.selectFile) window.selectFile(targetId);
                    if (window.graphEngine) window.graphEngine.selectNode(targetId);
                });
            });
        } else if (impactBadge) {
            impactBadge.textContent = '—';
            impactBadge.className = 'impact-level-badge';
            if (impactSummary) impactSummary.textContent = '';
            if (impactDirect) impactDirect.innerHTML = '<span class="small-text text-muted">No data</span>';
            if (impactIndirect) impactIndirect.innerHTML = '<span class="small-text text-muted">No data</span>';
            if (impactTotal) impactTotal.innerHTML = '';
        }

        // Auto-open the code viewer for this file
        if (window.openCodeViewer) {
            window.openCodeViewer(file.path);
        }

        lucide.createIcons();
    };

    // Filter tree
    const searchInput = document.getElementById('file-search');
    searchInput.addEventListener('input', (e) => {
        const val = e.target.value.toLowerCase();
        document.querySelectorAll('.tree-node').forEach(node => {
            if(node.textContent.toLowerCase().includes(val)) {
                node.style.display = 'flex';
            } else {
                node.style.display = 'none';
            }
        });
    });

    buildTree();

    // Allow app.js to rebuild the sidebar when repo data changes
    window.reinitSidebar = function() {
        const data = window.mockRepoData;
        if (!data) return;
        buildTree();
        // Reset details panel
        detailsEmpty.classList.remove('hidden');
        detailsContent.classList.add('hidden');
    };

    // ─── React to Learning Mode changes ───────────────────────────────────
    if (window.LearningMode) {
        window.LearningMode.onModeChange(() => {
            buildTree();
        });
    }
});
