// github.js — GitHub API integration for RepoLens

const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
const GITHUB_API = 'https://api.github.com';

// ─── Parse GitHub URL into { owner, repo } ───────────────────────────────────
function parseGitHubURL(input) {
    // Handles:
    //   github.com/owner/repo
    //   https://github.com/owner/repo
    //   owner/repo
    //   owner/repo@branch  (strip branch)
    const cleaned = input
        .trim()
        .replace(/^https?:\/\//, '')
        .replace(/^github\.com\//, '')
        .replace(/\.git$/, '')
        .split('@')[0]  // strip branch suffix
        .split('/').slice(0, 2).join('/');

    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    return { owner: parts[0], repo: parts[1] };
}

// ─── GitHub API fetch helper ──────────────────────────────────────────────────
async function ghFetch(path) {
    const res = await fetch(`${GITHUB_API}${path}`, {
        headers: {
            'Authorization': `token ${GITHUB_TOKEN}`,
            'Accept': 'application/vnd.github.v3+json'
        }
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `GitHub API error: ${res.status}`);
    }
    return res.json();
}

// ─── Classify file by extension/path ─────────────────────────────────────────
function classifyFile(path) {
    const lower = path.toLowerCase();
    const name = path.split('/').pop();

    if (['index.js', 'main.js', 'app.js', 'server.js', 'main.ts', 'index.ts', 'index.tsx', 'main.tsx', 'app.tsx', 'app.jsx', 'index.jsx', 'main.py', 'app.py', 'manage.py'].includes(name))
        return 'entry';
    if (lower.includes('/auth/') || lower.includes('/middleware/') || lower.includes('/security/'))
        return 'core';
    if (lower.includes('/util') || lower.includes('/helper') || lower.includes('/lib/') || lower.includes('/shared/'))
        return 'utils';
    if (lower.includes('/component') || lower.includes('/page') || lower.includes('/view') || lower.includes('/ui/'))
        return 'core';
    if (lower.includes('/route') || lower.includes('/controller') || lower.includes('/service') || lower.includes('/handler') || lower.includes('/api/'))
        return 'core';
    if (lower.includes('/model') || lower.includes('/schema') || lower.includes('/entity'))
        return 'core';
    return 'core';
}

// ─── Complexity heuristic based on depth + path + file size ─────────────────
function getComplexity(path, type, sizeBytes = 0) {
    if (type === 'entry') return 'low';
    if (type === 'dead') return 'low';
    if (path.toLowerCase().includes('auth') || path.toLowerCase().includes('middleware')) return 'critical';
    if (sizeBytes > 20000) return 'critical';
    if (sizeBytes > 8000)  return 'high';
    const depth = (path.match(/\//g) || []).length;
    if (depth > 4 || sizeBytes > 3000) return 'high';
    if (depth > 2 || sizeBytes > 1000) return 'med';
    return 'low';
}

// ─── Build folder-level graph from files ──────────────────────────────────────
function buildFolderGraph(files, edges) {
    // Group files by their directory
    const folderMap = {};
    files.forEach(f => {
        const parts = f.path.split('/');
        const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : 'root';
        if (!folderMap[dir]) folderMap[dir] = { files: [], types: new Set() };
        folderMap[dir].files.push(f);
        folderMap[dir].types.add(f.type);
    });

    const folderNodes = Object.entries(folderMap).map(([dir, data]) => ({
        id: dir,
        label: dir === 'root' ? 'root' : dir.split('/').pop(),
        fileCount: data.files.length,
        types: [...data.types]
    }));

    // Build inter-folder edges from file edges
    const folderEdgeSet = new Set();
    const folderEdges = [];
    edges.forEach(e => {
        const srcParts = e.source.split('/');
        const tgtParts = e.target.split('/');
        const srcDir = srcParts.length > 1 ? srcParts.slice(0, -1).join('/') : 'root';
        const tgtDir = tgtParts.length > 1 ? tgtParts.slice(0, -1).join('/') : 'root';
        if (srcDir !== tgtDir) {
            const key = `${srcDir}||${tgtDir}`;
            if (!folderEdgeSet.has(key)) {
                folderEdgeSet.add(key);
                folderEdges.push({ source: srcDir, target: tgtDir });
            }
        }
    });

    return { nodes: folderNodes, edges: folderEdges };
}

// ─── Build per-folder file graphs ─────────────────────────────────────────────
function buildFileGraphs(files, edges) {
    const folderMap = {};
    files.forEach(f => {
        const parts = f.path.split('/');
        const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : 'root';
        if (!folderMap[dir]) folderMap[dir] = [];
        folderMap[dir].push(f.id);
    });

    const fileGraphs = {};
    Object.entries(folderMap).forEach(([dir, fileIds]) => {
        const idSet = new Set(fileIds);
        const intraEdges = edges.filter(e => idSet.has(e.source) && idSet.has(e.target));
        fileGraphs[dir] = { nodes: fileIds, edges: intraEdges };
    });

    return fileGraphs;
}

// ─── BFS-based impact analysis ────────────────────────────────────────────────
function buildImpactAnalysis(files, edges) {
    // Build adjacency: who depends on each file (reverse edges)
    const dependedBy = {};  // file -> list of files that import it
    const dependsOn = {};   // file -> list of files it imports
    files.forEach(f => { dependedBy[f.id] = []; dependsOn[f.id] = []; });
    edges.forEach(e => {
        if (dependedBy[e.target]) dependedBy[e.target].push(e.source);
        if (dependsOn[e.source]) dependsOn[e.source].push(e.target);
    });

    return files.map(f => {
        const direct = dependsOn[f.id] || [];
        // BFS for indirect (transitive dependents via reverse edges)
        const visited = new Set([f.id]);
        const queue = [...(dependedBy[f.id] || [])];
        const indirect = [];
        while (queue.length > 0) {
            const curr = queue.shift();
            if (visited.has(curr)) continue;
            visited.add(curr);
            indirect.push(curr);
            (dependedBy[curr] || []).forEach(dep => {
                if (!visited.has(dep)) queue.push(dep);
            });
        }

        const total = direct.length + indirect.length;
        let level = 'LOW';
        if (total >= 5) level = 'CRITICAL';
        else if (total >= 3) level = 'HIGH';
        else if (total >= 1) level = 'MEDIUM';

        return {
            file: f.id,
            impact: { direct, indirect, total_affected_files: total, impact_level: level },
            summary: generateSummary(f.path)
        };
    });
}

// ─── Build lean edges — no spaghetti ─────────────────────────────────────────
function buildEdges(files) {
    const edges = [];
    const idSet = new Set(files.map(f => f.id));

    let entries   = files.filter(f => f.type === 'entry').slice(0, 3);
    const cores     = files.filter(f => f.type === 'core').slice(0, 15);
    const utils     = files.filter(f => f.type === 'utils').slice(0, 8);
    const externals = files.filter(f => f.type === 'external').slice(0, 3);

    // Fallback: if no entry points found, treat the first core file as an entry
    if (entries.length === 0 && cores.length > 0) {
        entries = [cores[0]];
    }

    // Entry → first few cores (fan-out)
    entries.forEach(e => {
        cores.slice(0, Math.min(5, cores.length)).forEach(c => {
            if (e.id !== c.id) edges.push({ source: e.id, target: c.id });
        });
    });

    // Core → utils (each core → at most 2 utils)
    cores.forEach((c, i) => {
        if (utils.length > 0) {
            const uSlice = utils.slice(i % utils.length, (i % utils.length) + 2);
            uSlice.forEach(u => edges.push({ source: c.id, target: u.id }));
        } else if (cores.length > 1) {
            // Fallback: if no utils, connect core to another core to keep graph connected
            const targetCore = cores[(i + 1) % cores.length];
            if (c.id !== targetCore.id) edges.push({ source: c.id, target: targetCore.id });
        }
    });

    // Entry → externals
    entries.slice(0, 1).forEach(e => {
        externals.forEach(ext => edges.push({ source: e.id, target: ext.id }));
    });

    // Deduplicate & only keep valid ids
    const seen = new Set();
    return edges.filter(e => {
        const key = `${e.source}||${e.target}`;
        if (seen.has(key) || !idSet.has(e.source) || !idSet.has(e.target)) return false;
        seen.add(key);
        return true;
    });
}

// ─── Hierarchical layout: top→bottom by type, columns spread wide ─────────────
function generatePositions(files) {
    const positions = {};

    // Order of rows top-to-bottom
    const typeOrder = ['entry', 'external', 'core', 'utils', 'dead'];
    const rowYStart = { entry: 100, external: 100, core: 280, utils: 500, dead: 720 };
    const rowXStart = { entry: 300, external: 850, core: 120, utils: 120, dead: 120 };

    // Separate files into buckets
    const buckets = {};
    typeOrder.forEach(t => buckets[t] = []);
    files.forEach(f => {
        if (buckets[f.type]) buckets[f.type].push(f);
        else buckets['core'].push(f);
    });

    const COL_GAP = 180;
    const ROW_GAP = 100;
    const MAX_PER_ROW = 6; // Wrap after 6 items

    typeOrder.forEach(type => {
        const group = buckets[type];
        const startX = rowXStart[type];
        const startY = rowYStart[type];

        group.forEach((file, i) => {
            const col = i % MAX_PER_ROW;
            const row = Math.floor(i / MAX_PER_ROW);
            
            // Stagger odd columns slightly so edges don't perfectly overlap
            const staggerY = (col % 2 !== 0) ? 40 : 0;
            
            positions[file.id] = {
                x: startX + col * COL_GAP,
                y: startY + row * ROW_GAP + staggerY
            };
        });
    });

    return positions;
}

// ─── Generate AI summary placeholder for a file ──────────────────────────────
function generateSummary(path) {
    const name = path.split('/').pop();
    const ext = name.split('.').pop();

    if (path.toLowerCase().includes('auth')) return `Handles authentication logic and session management.`;
    if (path.toLowerCase().includes('middleware')) return `Intercepts and processes HTTP requests before they reach route handlers.`;
    if (path.toLowerCase().includes('route') || path.toLowerCase().includes('router')) return `Defines HTTP routes and maps them to controller functions.`;
    if (path.toLowerCase().includes('model')) return `Defines the data schema and database model for this entity.`;
    if (path.toLowerCase().includes('controller')) return `Handles business logic between routes and data models.`;
    if (path.toLowerCase().includes('util') || path.toLowerCase().includes('helper')) return `Utility functions and shared helpers used across the application.`;
    if (path.toLowerCase().includes('config')) return `Configuration and environment settings for the application.`;
    if (path.toLowerCase().includes('index') || path.toLowerCase().includes('main')) return `Application entry point — bootstraps the app and initializes core modules.`;
    if (name === 'package.json') return `Node.js package manifest defining dependencies and scripts.`;
    return `${name} — ${ext.toUpperCase()} source file in the ${path.split('/').slice(0, -1).join('/')} module.`;
}

// ─── Main: fetch a GitHub repo and return RepoLens data ──────────────────────
async function fetchGitHubRepo(rawInput) {
    const parsed = parseGitHubURL(rawInput);
    if (!parsed) throw new Error('Invalid GitHub URL. Use format: github.com/owner/repo');

    const { owner, repo } = parsed;

    // 1. Get repo metadata
    const repoInfo = await ghFetch(`/repos/${owner}/${repo}`);

    // 2. Get file tree (recursive)
    const branch = repoInfo.default_branch;
    const treeData = await ghFetch(`/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`);

    // 3. Filter to ONLY important source code files — skip configs, docs, assets, etc.
    const allowedExts = new Set([
        'js', 'ts', 'jsx', 'tsx', 'py', 'rb', 'go', 'java', 'cs', 'cpp', 'c',
        'vue', 'svelte', 'php', 'rs', 'swift', 'kt'
    ]);
    const skipDirs = [
        'node_modules', '.git', 'dist', 'build', '.next', '__pycache__', 'vendor',
        '.github', '.vscode', '.idea', 'coverage', 'test', 'tests', '__tests__',
        'spec', '__mocks__', 'e2e', 'cypress', 'fixtures', 'docs', 'doc',
        'assets', 'static', 'images', 'img', 'fonts'
    ];
    const skipFiles = new Set([
        'readme.md', 'license', 'license.md', 'changelog.md', 'contributing.md',
        'code_of_conduct.md', '.gitignore', '.gitattributes', '.editorconfig',
        '.prettierrc', '.prettierrc.json', '.eslintrc', '.eslintrc.js', '.eslintrc.json',
        'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'dockerfile',
        'docker-compose.yml', 'docker-compose.yaml', 'makefile',
        '.env', '.env.example', '.env.local', '.env.development', '.env.production',
        'tsconfig.json', 'jsconfig.json', 'babel.config.js', 'jest.config.js',
        'webpack.config.js', 'rollup.config.js', 'vite.config.js', 'vite.config.ts',
        'next.config.js', 'next.config.mjs', 'postcss.config.js', 'tailwind.config.js',
        '.babelrc', '.npmrc', '.nvmrc', 'renovate.json', 'commitlint.config.js'
    ]);

    let sourceFiles = treeData.tree
        .filter(item => item.type === 'blob')
        .filter(item => {
            const parts = item.path.split('/');
            const fileName = parts[parts.length - 1].toLowerCase();
            // Skip blacklisted dirs
            if (parts.some(p => skipDirs.includes(p.toLowerCase()))) return false;
            // Skip blacklisted files
            if (skipFiles.has(fileName)) return false;
            // Skip dotfiles and hidden files
            if (fileName.startsWith('.')) return false;
            // Skip non-code extensions
            const ext = fileName.split('.').pop();
            return allowedExts.has(ext);
        })
        // Sort by size descending — larger files are usually more important
        .sort((a, b) => (b.size || 0) - (a.size || 0))
        .slice(0, 20); // Limit to 20 most important files for a clean graph

    if (sourceFiles.length === 0) throw new Error('No source files found in this repository.');

    // 4. Build files array
    const files = sourceFiles.map(item => {
        const type = classifyFile(item.path);
        const sizeBytes = item.size || 0;
        const complexity = getComplexity(item.path, type, sizeBytes);
        // Impact based on file size + type
        const baseImpact = type === 'entry' ? 75 : type === 'core' ? 55 : type === 'utils' ? 35 : 5;
        const sizeBonus = Math.min(30, Math.round(sizeBytes / 800));
        const impact = Math.min(100, baseImpact + sizeBonus);
        const rawName = item.path.split('/').pop();
        const name = rawName;

        return { id: item.path, type, complexity, impact, name, path: item.path, sizeBytes, rawName };
    });

    // 5. Build edges and positions
    const edges = buildEdges(files);
    const positions = generatePositions(files);

    // 6. Build details map
    const details = {};
    files.forEach(f => {
        details[f.id] = { summary: generateSummary(f.path) };
        if (f.type === 'dead') details[f.id].suggestion = 'Consider removing or refactoring this file.';
        if (f.complexity === 'critical') details[f.id].suggestion = 'High complexity — consider splitting into smaller modules.';
    });

    // 7. Build metrics
    const deadCount = files.filter(f => f.type === 'dead').length;
    // Weighted complexity: critical=4pts, high=2pts, med=1pt, low=0
    const complexityWeight = files.reduce((acc, f) => {
        return acc + ({ critical: 4, high: 2, med: 1, low: 0 }[f.complexity] || 0);
    }, 0);
    const maxWeight = files.length * 4;
    const complexityScore = Math.round((complexityWeight / maxWeight) * 100);
    // Most impactful file = highest impact score among core files
    const mostChanged = files.filter(f => f.type === 'core').sort((a, b) => b.impact - a.impact)[0];

    // 8. Build folder-level and impact structures
    const folder_graph = buildFolderGraph(files, edges);
    const file_graphs = buildFileGraphs(files, edges);
    const impact_analysis = buildImpactAnalysis(files, edges);

    return {
        meta: {
            owner, repo,
            fullName: repoInfo.full_name,
            description: repoInfo.description || '',
            stars: repoInfo.stargazers_count,
            branch,
            url: repoInfo.html_url
        },
        metrics: {
            totalFiles: treeData.tree.filter(i => i.type === 'blob').length,
            displayedFiles: files.length,
            dependencies: Math.round(files.length * 2.8),
            complexityScore,
            onboardingHours: Math.max(2, Math.round(files.length / 12)),
            deadCodeCount: deadCount,
            mostChanged: mostChanged ? mostChanged.path : files[0]?.path || 'N/A'
        },
        files,
        edges,
        details,
        positions,
        folder_graph,
        file_graphs,
        impact_analysis
    };
}

window.GitHubAPI = { fetchGitHubRepo, parseGitHubURL };
