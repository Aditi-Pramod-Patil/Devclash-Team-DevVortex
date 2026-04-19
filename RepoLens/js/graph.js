// graph.js — Clean file-level graph (no folder drill-down)

document.addEventListener('DOMContentLoaded', () => {
    const container = document.getElementById('graph-container');
    const canvas = document.getElementById('graph-edges');
    const ctx = canvas.getContext('2d');
    const nodesLayer = document.getElementById('nodes-layer');
    const tooltip = document.createElement('div');
    tooltip.className = 'graph-tooltip';
    document.body.appendChild(tooltip);

    // ── State ──────────────────────────────────────────────
    let scale = 1;
    let translateX = 0;
    let translateY = 0;
    let isDragging = false;
    let dragStartX, dragStartY;
    let nodesMap = new Map();
    let animFrame = null;
    let edgeDashOffset = 0;

    // ── Canvas resize ─────────────────────────────────────
    function resizeCanvas() {
        const rect = container.getBoundingClientRect();
        canvas.width = rect.width * window.devicePixelRatio;
        canvas.height = rect.height * window.devicePixelRatio;
        canvas.style.width = rect.width + 'px';
        canvas.style.height = rect.height + 'px';
        ctx.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
        draw();
    }

    // ── Dot-grid background ───────────────────────────────
    function drawGrid() {
        const rect = container.getBoundingClientRect();
        const w = rect.width, h = rect.height;
        const gap = 28;
        ctx.save();
        for (let x = (translateX % (gap * scale)); x < w; x += gap * scale) {
            for (let y = (translateY % (gap * scale)); y < h; y += gap * scale) {
                ctx.beginPath();
                ctx.arc(x, y, 0.8, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
                ctx.fill();
            }
        }
        ctx.restore();
    }

    // ── Arrow head helper ─────────────────────────────────
    function drawArrowHead(x, y, angle, size, color) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-size, -size * 0.5);
        ctx.lineTo(-size, size * 0.5);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
    }

    // ── File color helpers ────────────────────────────────
    function getFileColor(type) {
        const map = {
            'entry': 'var(--green)', 'core': 'var(--cyan)',
            'utils': 'var(--yellow)', 'dead': 'var(--red)', 'external': 'var(--purple)'
        };
        return map[type] || 'var(--text-main)';
    }

    function getFileColorRaw(type) {
        const map = {
            'entry': '#00ff88', 'core': '#00d4ff',
            'utils': '#facc15', 'dead': '#ff3366', 'external': '#7c3aed'
        };
        return map[type] || '#94a3b8';
    }

    // ── Smart radial layout based on file type hierarchy ──
    function computeLayout(files) {
        const positions = {};
        
        // Group by type for layered radial
        const entries = files.filter(f => f.type === 'entry');
        const cores = files.filter(f => f.type === 'core');
        const utils = files.filter(f => f.type === 'utils');
        const dead = files.filter(f => f.type === 'dead');
        const external = files.filter(f => f.type === 'external');

        const cx = 500, cy = 380;

        // Entries at center-top
        entries.forEach((f, i) => {
            const spread = entries.length > 1 ? (i - (entries.length - 1) / 2) * 160 : 0;
            positions[f.id] = { x: cx + spread, y: cy - 200 };
        });

        // Core files in middle ring
        const coreRadius = Math.max(180, cores.length * 28);
        cores.forEach((f, i) => {
            const angle = (i / cores.length) * Math.PI * 2 - Math.PI / 2;
            positions[f.id] = {
                x: cx + Math.cos(angle) * coreRadius,
                y: cy + Math.sin(angle) * coreRadius * 0.7
            };
        });

        // Utils in outer ring
        const utilRadius = coreRadius + 140;
        utils.forEach((f, i) => {
            const angle = (i / utils.length) * Math.PI * 2 + Math.PI / 4;
            positions[f.id] = {
                x: cx + Math.cos(angle) * utilRadius,
                y: cy + Math.sin(angle) * utilRadius * 0.65
            };
        });

        // Dead code bottom-left
        dead.forEach((f, i) => {
            positions[f.id] = {
                x: cx - 320 + i * 120,
                y: cy + 260 + (i % 2) * 40
            };
        });

        // External top-right
        external.forEach((f, i) => {
            positions[f.id] = {
                x: cx + 300 + i * 100,
                y: cy - 250 + (i % 2) * 50
            };
        });

        return positions;
    }

    // ── Render files directly ─────────────────────────────
    function renderGraph() {
        nodesLayer.innerHTML = '';
        nodesMap.clear();

        const data = window.mockRepoData;
        if (!data || !data.files) return;

        // Hide back button (not needed anymore)
        const backBtn = document.getElementById('btn-back-folders');
        if (backBtn) backBtn.classList.add('hidden');

        const positions = (window.customPositions && Object.keys(window.customPositions).length > 0)
            ? window.customPositions
            : computeLayout(data.files);

        data.files.forEach(file => {
            const pos = positions[file.id] || { x: 200 + Math.random() * 600, y: 100 + Math.random() * 500 };
            const color = getFileColor(file.type);
            const colorRaw = getFileColorRaw(file.type);

            const nodeEl = document.createElement('div');
            nodeEl.className = 'graph-node';
            nodeEl.style.borderColor = colorRaw + '30';

            // Show short name — just filename, not full path
            const shortName = file.name || file.path.split('/').pop();

            nodeEl.innerHTML = `
                <div class="dot" style="background:${color}; box-shadow: 0 0 6px ${color}; width:7px; height:7px; border-radius:50%; flex-shrink:0;"></div>
                <span>${shortName}</span>
            `;

            nodeEl.addEventListener('mousedown', e => e.stopPropagation());
            nodeEl.addEventListener('click', e => {
                e.stopPropagation();
                window.graphEngine.selectNode(file.id);
                if (window.selectFile) window.selectFile(file.id);
            });

            nodeEl.addEventListener('mouseenter', () => {
                const details = data.details[file.id];
                tooltip.innerHTML = `
                    <div style="margin-bottom: 4px;">
                        <span style="font-weight: 600; font-size: 14px; color: #fff;">${shortName}</span>
                        <div style="font-size: 10px; color: #888; font-family: monospace; margin-top: 2px;">${file.path}</div>
                    </div>
                    <p style="margin: 0; font-size: 12px; color: #ccc;">${details ? details.summary : 'No summary'}</p>
                `;
                tooltip.style.opacity = 1;
                const rect = nodeEl.getBoundingClientRect();
                tooltip.style.left = rect.left + 'px';
                tooltip.style.top = (rect.top - tooltip.offsetHeight - 10) + 'px';
            });
            nodeEl.addEventListener('mouseleave', () => { tooltip.style.opacity = 0; });

            nodesLayer.appendChild(nodeEl);
            nodesMap.set(file.id, { id: file.id, el: nodeEl, x: pos.x, y: pos.y, file });
        });

        setTimeout(() => centerGraph(), 50);
    }

    // ── Main draw loop ────────────────────────────────────
    function draw() {
        const rect = container.getBoundingClientRect();
        ctx.clearRect(0, 0, rect.width, rect.height);

        drawGrid();

        ctx.save();
        ctx.translate(translateX, translateY);
        ctx.scale(scale, scale);

        const data = window.mockRepoData;
        edgeDashOffset -= 0.15;
        drawEdges(data);

        ctx.restore();
        updateNodePositions(data);
    }

    // ── Draw edges between files ──────────────────────────
    function drawEdges(data) {
        if (!data || !data.edges) return;

        data.edges.forEach(edge => {
            const src = nodesMap.get(edge.source);
            const tgt = nodesMap.get(edge.target);
            if (!src || !tgt) return;

            const srcFile = src.file;
            const tgtFile = tgt.file;
            const srcColor = getFileColorRaw(srcFile?.type);
            const tgtColor = getFileColorRaw(tgtFile?.type);

            // Check if highlighted
            let isHighlighted = false;
            let highlightColor = null;
            if (window.graphEngine.selectedNodeId) {
                if (edge.source === window.graphEngine.selectedNodeId) {
                    isHighlighted = true;
                    highlightColor = '#00ff88cc'; // outgoing = green
                } else if (edge.target === window.graphEngine.selectedNodeId) {
                    isHighlighted = true;
                    highlightColor = '#ff3366cc'; // incoming = red
                }
            }

            // Gradient stroke
            const grad = ctx.createLinearGradient(src.x, src.y, tgt.x, tgt.y);
            if (isHighlighted) {
                grad.addColorStop(0, highlightColor);
                grad.addColorStop(1, highlightColor);
            } else if (window.graphEngine.selectedNodeId) {
                // Dim unrelated edges
                grad.addColorStop(0, 'rgba(255,255,255,0.03)');
                grad.addColorStop(1, 'rgba(255,255,255,0.03)');
            } else {
                grad.addColorStop(0, srcColor + '40');
                grad.addColorStop(1, tgtColor + '40');
            }

            // Quadratic curve
            const midX = (src.x + tgt.x) / 2;
            const midY = (src.y + tgt.y) / 2;
            const dx = tgt.x - src.x;
            const dy = tgt.y - src.y;
            const cpX = midX - dy * 0.12;
            const cpY = midY + dx * 0.12;

            ctx.beginPath();
            ctx.moveTo(src.x, src.y);
            ctx.quadraticCurveTo(cpX, cpY, tgt.x, tgt.y);
            ctx.strokeStyle = grad;
            ctx.lineWidth = isHighlighted ? 2.5 : 1.5;
            ctx.setLineDash(isHighlighted ? [] : [6, 4]);
            ctx.lineDashOffset = edgeDashOffset * 10;
            ctx.stroke();
            ctx.setLineDash([]);

            // Arrowhead
            const angle = Math.atan2(tgt.y - cpY, tgt.x - cpX);
            const arrowColor = isHighlighted ? highlightColor : tgtColor + '55';
            drawArrowHead(tgt.x, tgt.y, angle, 6, arrowColor);
        });
    }

    // ── Update DOM node positions ─────────────────────────
    function updateNodePositions(data) {
        nodesMap.forEach(n => {
            const screenX = n.x * scale + translateX;
            const screenY = n.y * scale + translateY;
            n.el.style.left = screenX + 'px';
            n.el.style.top = screenY + 'px';
            n.el.style.transform = `translate(-50%, -50%) scale(${scale})`;

            if (window.graphEngine.selectedNodeId) {
                const isSelected = n.id === window.graphEngine.selectedNodeId;
                const edges = data?.edges || [];
                const isNeighbor = edges.some(e =>
                    (e.source === n.id && e.target === window.graphEngine.selectedNodeId) ||
                    (e.target === n.id && e.source === window.graphEngine.selectedNodeId)
                );
                if (isSelected || isNeighbor) {
                    n.el.style.opacity = '1';
                    n.el.style.filter = 'none';
                } else {
                    n.el.style.opacity = '0.25';
                    n.el.style.filter = 'grayscale(80%)';
                }
            } else if (window.graphEngine.highlightedNodes.length > 0) {
                if (window.graphEngine.highlightedNodes.includes(n.id)) {
                    n.el.style.opacity = '1';
                    n.el.classList.add('node-pulse');
                } else {
                    n.el.style.opacity = '0.2';
                    n.el.classList.remove('node-pulse');
                }
            } else {
                n.el.style.opacity = '1';
                n.el.style.filter = 'none';
                n.el.classList.remove('node-pulse');
            }
        });
    }

    // ── Center/fit graph ──────────────────────────────────
    function centerGraph() {
        if (nodesMap.size === 0) {
            const rect = container.getBoundingClientRect();
            translateX = rect.width / 2 - 500;
            translateY = rect.height / 2 - 300;
            scale = 0.85;
            draw();
            return;
        }

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        nodesMap.forEach(n => {
            minX = Math.min(minX, n.x);
            minY = Math.min(minY, n.y);
            maxX = Math.max(maxX, n.x);
            maxY = Math.max(maxY, n.y);
        });

        const contentW = maxX - minX + 200;
        const contentH = maxY - minY + 120;
        const rect = container.getBoundingClientRect();

        const scaleX = rect.width / (contentW + 120);
        const scaleY = rect.height / (contentH + 120);
        scale = Math.min(scaleX, scaleY, 1.1);

        translateX = (rect.width - contentW * scale) / 2 - minX * scale;
        translateY = (rect.height - contentH * scale) / 2 - minY * scale;
        draw();
    }

    // ── Animation loop for edge dash flow ─────────────────
    function animate() {
        draw();
        animFrame = requestAnimationFrame(animate);
    }

    // ── Pan & Zoom ────────────────────────────────────────
    container.addEventListener('mousedown', e => {
        isDragging = true;
        dragStartX = e.clientX - translateX;
        dragStartY = e.clientY - translateY;
    });

    window.addEventListener('mousemove', e => {
        if (!isDragging) return;
        translateX = e.clientX - dragStartX;
        translateY = e.clientY - dragStartY;
    });

    window.addEventListener('mouseup', () => { isDragging = false; });

    container.addEventListener('wheel', e => {
        e.preventDefault();
        const zoomIntensity = 0.05;
        const wheel = e.deltaY < 0 ? 1 : -1;
        const zoom = Math.exp(wheel * zoomIntensity);

        const rect = container.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        translateX = mouseX - (mouseX - translateX) * zoom;
        translateY = mouseY - (mouseY - translateY) * zoom;
        scale *= zoom;
        scale = Math.max(0.2, Math.min(scale, 3));
    });

    window.addEventListener('resize', resizeCanvas);

    // ── Toolbar buttons ───────────────────────────────────
    document.getElementById('btn-zoom-in').addEventListener('click', () => { scale *= 1.2; draw(); });
    document.getElementById('btn-zoom-out').addEventListener('click', () => { scale /= 1.2; draw(); });
    document.getElementById('btn-fit').addEventListener('click', centerGraph);

    // ── Click on background to deselect ───────────────────
    container.addEventListener('click', (e) => {
        if (e.target === container || e.target === canvas) {
            window.graphEngine.selectedNodeId = null;
            window.graphEngine.highlightedNodes = [];
            nodesMap.forEach(n => n.el.classList.remove('selected', 'node-pulse'));
            draw();

            document.getElementById('details-empty').classList.remove('hidden');
            document.getElementById('details-content').classList.add('hidden');
            document.querySelectorAll('.tree-node').forEach(n => n.classList.remove('active'));
        }
    });

    // ── Graph Engine API ──────────────────────────────────
    window.graphEngine = {
        selectedNodeId: null,
        highlightedNodes: [],

        selectNode: function (id) {
            this.selectedNodeId = id;
            nodesMap.forEach(n => n.el.classList.remove('selected'));
            if (id) {
                const n = nodesMap.get(id);
                if (n) n.el.classList.add('selected');
            }
            draw();
        },

        highlightNodes: function (ids) {
            this.selectedNodeId = null;
            this.highlightedNodes = ids;
            nodesMap.forEach(n => n.el.classList.remove('selected'));
            if (ids.length > 0) {
                const n = nodesMap.get(ids[0]);
                if (n) {
                    const rect = container.getBoundingClientRect();
                    translateX = rect.width / 2 - (n.x * scale);
                    translateY = rect.height / 2 - (n.y * scale);
                }
            }
            draw();
        },

        clearHighlights: function () {
            this.highlightedNodes = [];
            this.selectedNodeId = null;
            nodesMap.forEach(n => n.el.classList.remove('selected'));
            draw();
        }
    };

    // ── Initialize ────────────────────────────────────────
    setTimeout(() => {
        renderGraph();
        resizeCanvas();
        animate();
    }, 100);

    // ── Re-init for new repo data ─────────────────────────
    window.reinitGraph = function () {
        const freshData = window.mockRepoData;
        if (!freshData) return;
        if (animFrame) cancelAnimationFrame(animFrame);
        nodesMap.clear();
        renderGraph();
        resizeCanvas();
        animate();
        // Also update the metrics bar
        if (window.populateMetrics) window.populateMetrics();
    };
});
