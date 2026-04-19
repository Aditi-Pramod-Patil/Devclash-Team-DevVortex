// app.js

// ─── Toast Notification System ───────────────────────────────────────────────
function showToast(message, type = 'info', duration = 3500) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    const icons = { info: 'info', success: 'check-circle', warn: 'alert-triangle' };
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<i data-lucide="${icons[type] || 'info'}" style="width:16px;height:16px;flex-shrink:0;"></i><span>${message}</span>`;
    container.appendChild(toast);
    lucide.createIcons({ el: toast });

    setTimeout(() => {
        toast.classList.add('hide');
        toast.addEventListener('animationend', () => toast.remove(), { once: true });
    }, duration);
}

// ─── Mock PDF Export ──────────────────────────────────────────────────────────
function exportPDF(filename = 'repo-analysis.pdf') {
    showToast(`Generating "${filename}"... Download will start shortly.`, 'info');
    setTimeout(() => showToast('PDF exported successfully!', 'success'), 2000);
}

document.addEventListener('DOMContentLoaded', () => {
    // Nav Elements
    const navDashboard = document.getElementById('nav-dashboard');
    const navCompare = document.getElementById('nav-compare');
    const landingView = document.getElementById('view-landing');
    const dashboardView = document.getElementById('view-dashboard');
    const compareInputView = document.getElementById('view-compare-input');
    const compareView = document.getElementById('view-compare');
    const historyView = document.getElementById('view-history');
    const loadingOverlay = document.getElementById('loading-overlay');
    
    // Buttons
    const btnAnalyze = document.getElementById('btn-analyze');
    const btnCompareHero = document.getElementById('btn-compare-hero');
    const btnFight = document.getElementById('btn-fight');
    const btnCancelCompare = document.getElementById('btn-cancel-compare');

    const authView = document.getElementById('view-auth-signin');
    const authViewSignup = document.getElementById('view-auth-signup');
    const heroView = document.getElementById('view-landing');
    const navHistory = document.getElementById('nav-history');

    // Navigation Logic
    function switchView(viewId) {
        [heroView, authView, authViewSignup, dashboardView, compareInputView, compareView, historyView].forEach(v => {
            if (v) {
                v.classList.remove('active');
                v.classList.add('hidden');
            }
        });

        // Reset all nav active states
        [navDashboard, navCompare, navHistory].forEach(n => { if (n) n.classList.remove('active'); });
        
        const target = document.getElementById(viewId);
        target.classList.remove('hidden');
        setTimeout(() => {
            target.classList.add('active');
            if (viewId === 'view-dashboard') {
                navDashboard.classList.add('active');
                window.dispatchEvent(new Event('resize'));
                // Re-render graph when dashboard becomes visible
                if (window.reinitGraph) window.reinitGraph();
                if (window.reinitSidebar) window.reinitSidebar();
                populateMetrics();
            } else if (viewId === 'view-compare' || viewId === 'view-compare-input') {
                navCompare.classList.add('active');
            } else if (viewId === 'view-history') {
                navHistory.classList.add('active');
                if (window.RepoHistory) window.RepoHistory.renderHistory();
            }
        }, 10);
    }

    // ─── Populate Metrics Bar ─────────────────────────────────────────────────
    function populateMetrics() {
        const data = window.mockRepoData;
        if (!data || !data.files) return;

        // If real metrics exist from GitHub, use them
        if (data.metrics) {
            const m = data.metrics;
            const complexityLabel = m.complexityScore > 60 ? 'HIGH' : m.complexityScore > 30 ? 'MED' : 'LOW';
            const complexityClass = m.complexityScore > 60 ? 'chip-critical' : m.complexityScore > 30 ? 'chip-warning' : 'chip-safe';
            document.getElementById('m-files').textContent    = m.totalFiles.toLocaleString();
            document.getElementById('m-deps').textContent     = m.dependencies.toLocaleString();
            const compEl = document.getElementById('m-complexity');
            compEl.textContent  = `${m.complexityScore}/100 (${complexityLabel})`;
            compEl.className    = `chip ${complexityClass}`;
            document.getElementById('m-onboard').textContent  = `~${m.onboardingHours} hrs`;
            document.getElementById('m-dead').textContent     = `${m.deadCodeCount} unused`;
            document.getElementById('m-hotfile').textContent  = m.mostChanged.split('/').pop();
            return;
        }

        // Compute from mock data
        const files = data.files;
        const edges = data.edges || [];

        const totalFiles = files.length;
        const dependencies = edges.length;

        // Complexity: weighted average
        const complexityWeight = files.reduce((acc, f) => {
            return acc + ({ critical: 4, high: 2, med: 1, low: 0 }[f.complexity] || 0);
        }, 0);
        const maxWeight = files.length * 4;
        const complexityScore = Math.round((complexityWeight / maxWeight) * 100);
        const complexityLabel = complexityScore > 60 ? 'HIGH' : complexityScore > 30 ? 'MED' : 'LOW';
        const complexityClass = complexityScore > 60 ? 'chip-critical' : complexityScore > 30 ? 'chip-warning' : 'chip-safe';

        const deadCount = files.filter(f => f.type === 'dead').length;
        const onboardingHrs = Math.max(2, Math.round(totalFiles / 5));
        
        // Hot file = highest impact
        const hotFile = [...files].sort((a, b) => b.impact - a.impact)[0];

        document.getElementById('m-files').textContent    = totalFiles;
        document.getElementById('m-deps').textContent     = dependencies;
        const compEl = document.getElementById('m-complexity');
        compEl.textContent  = `${complexityScore}/100 (${complexityLabel})`;
        compEl.className    = `chip ${complexityClass}`;
        document.getElementById('m-onboard').textContent  = `~${onboardingHrs} hrs`;
        document.getElementById('m-dead').textContent     = deadCount > 0 ? `${deadCount} unused` : '0 ✓';
        document.getElementById('m-hotfile').textContent  = hotFile ? hotFile.name : '—';
    }

    // ─── Analyze Flow (GitHub API) ────────────────────────────────────────────
    btnAnalyze.addEventListener('click', async () => {
        const repoInput = document.getElementById('repo-input').value.trim();
        if (!repoInput) {
            showToast('Please enter a GitHub repository URL.', 'warn');
            return;
        }

        const loadingTitle    = document.getElementById('loading-title');
        const loadingSubtitle = document.getElementById('loading-subtitle');

        // Show overlay
        loadingOverlay.classList.remove('hidden');
        loadingTitle.textContent    = 'Fetching Repository...';
        loadingSubtitle.textContent = 'Connecting to GitHub API';

        try {
            // Step 1: fetch
            loadingSubtitle.textContent = 'Fetching file tree from GitHub...';
            const repoData = await window.GitHubAPI.fetchGitHubRepo(repoInput);

            // Step 2: update global data so graph.js and sidebar.js can use it
            loadingSubtitle.textContent = 'Building dependency graph...';
            window.mockRepoData = {
                meta:    repoData.meta,
                metrics: repoData.metrics,
                files:   repoData.files,
                edges:   repoData.edges,
                details: repoData.details,
                folder_graph:    repoData.folder_graph,
                file_graphs:     repoData.file_graphs,
                impact_analysis: repoData.impact_analysis
            };
            // Store custom positions for graph
            window.customPositions = repoData.positions;

            // Step 3: re-initialize graph and sidebar with new data
            loadingSubtitle.textContent = 'Rendering architecture graph...';
            await new Promise(r => setTimeout(r, 300)); // tiny pause for UX

            loadingOverlay.classList.add('hidden');
            switchView('view-dashboard');

            // Update metrics bar with real data
            const m = repoData.metrics;
            const complexityLabel = m.complexityScore > 60 ? 'HIGH' : m.complexityScore > 30 ? 'MED' : 'LOW';
            const complexityClass = m.complexityScore > 60 ? 'chip-critical' : m.complexityScore > 30 ? 'chip-warning' : 'chip-safe';
            document.getElementById('m-files').textContent    = m.totalFiles.toLocaleString();
            document.getElementById('m-deps').textContent     = m.dependencies.toLocaleString();
            const compEl = document.getElementById('m-complexity');
            compEl.textContent  = `${m.complexityScore}/100 (${complexityLabel})`;
            compEl.className    = `chip ${complexityClass}`;
            document.getElementById('m-onboard').textContent  = `~${m.onboardingHours} hours`;
            document.getElementById('m-dead').textContent     = `${m.deadCodeCount} unused`;
            document.getElementById('m-hotfile').textContent  = m.mostChanged.split('/').pop();

            // Update page title to reflect real repo
            document.title = `RepoLens — ${repoData.meta.fullName}`;

            // Re-render graph and sidebar
            if (window.reinitGraph)   window.reinitGraph();
            if (window.reinitSidebar) window.reinitSidebar();

            showToast(`✓ Loaded ${repoData.meta.fullName} — ${repoData.metrics.displayedFiles} files mapped`, 'success', 4000);

            // Track in history
            if (window.RepoHistory) {
                window.RepoHistory.trackRepo({
                    name: repoData.meta.fullName,
                    url: repoData.meta.url,
                    action: 'viewed',
                    meta: {
                        description: repoData.meta.description,
                        stars: repoData.meta.stars,
                        branch: repoData.meta.branch
                    }
                });
            }

            // Auto-select first file
            setTimeout(() => {
                const firstNode = document.querySelector('.tree-node');
                if (firstNode) firstNode.click();
            }, 300);

        } catch (err) {
            loadingOverlay.classList.add('hidden');
            showToast(`GitHub Error: ${err.message}`, 'warn', 6000);
            console.error('GitHub API error:', err);
        }
    });

    btnCompareHero.addEventListener('click', () => switchView('view-compare-input'));

    navCompare.addEventListener('click', (e) => {
        e.preventDefault();
        switchView('view-compare-input');
    });

    btnFight.addEventListener('click', () => {
        const repoA = document.getElementById('repo-a-input').value.trim();
        const repoB = document.getElementById('repo-b-input').value.trim();
        if (!repoA || !repoB) {
            showToast('Please enter both repository URLs.', 'warn');
            return;
        }
        loadingOverlay.classList.remove('hidden');
        setTimeout(() => {
            loadingOverlay.classList.add('hidden');
            switchView('view-compare');
            showToast('Architectural duel ready!', 'success');
        }, 1500);
    });

    btnCancelCompare.addEventListener('click', () => switchView('view-landing'));

    navDashboard.addEventListener('click', (e) => {
        e.preventDefault();
        switchView('view-dashboard');
    });

    // ─── History Navigation ───────────────────────────────────────────────────
    if (navHistory) {
        navHistory.addEventListener('click', (e) => {
            e.preventDefault();
            switchView('view-history');
        });
    }

    // ─── History: reopen a repo from history card ────────────────────────────
    window.historyOpenRepo = function (repoName) {
        const repoInput = document.getElementById('repo-input');
        if (repoInput) repoInput.value = repoName;
        switchView('view-landing');
        setTimeout(() => {
            const btn = document.getElementById('btn-analyze');
            if (btn) btn.click();
        }, 100);
    };

    // ─── History: clear confirmation ─────────────────────────────────────────
    const btnClearHistory = document.getElementById('btn-clear-history');
    const confirmOverlay = document.getElementById('history-confirm-overlay');
    const btnConfirmCancel = document.getElementById('btn-confirm-cancel');
    const btnConfirmClear = document.getElementById('btn-confirm-clear');
    const btnHistoryGoHome = document.getElementById('btn-history-go-home');

    if (btnClearHistory && confirmOverlay) {
        btnClearHistory.addEventListener('click', () => {
            confirmOverlay.classList.remove('hidden');
            if (window.lucide) lucide.createIcons({ el: confirmOverlay });
        });
    }
    if (btnConfirmCancel && confirmOverlay) {
        btnConfirmCancel.addEventListener('click', () => {
            confirmOverlay.classList.add('hidden');
        });
    }
    if (btnConfirmClear && confirmOverlay) {
        btnConfirmClear.addEventListener('click', () => {
            if (window.RepoHistory) window.RepoHistory.clearHistory();
            confirmOverlay.classList.add('hidden');
            showToast('History cleared.', 'info', 2500);
        });
    }
    if (confirmOverlay) {
        confirmOverlay.addEventListener('click', (e) => {
            if (e.target === confirmOverlay) confirmOverlay.classList.add('hidden');
        });
    }
    if (btnHistoryGoHome) {
        btnHistoryGoHome.addEventListener('click', () => switchView('view-landing'));
    }

    // ─── Natural Language Query ───────────────────────────────────────────────
    const queryInput = document.getElementById('nl-query');
    const btnQuerySubmit = document.getElementById('btn-query-submit');
    const queryResult = document.getElementById('query-result');
    const queryText = document.getElementById('query-result-text');
    const btnCloseQuery = document.getElementById('btn-close-query');

    btnQuerySubmit.addEventListener('click', handleQuery);
    queryInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleQuery();
    });

    btnCloseQuery.addEventListener('click', () => {
        queryResult.classList.add('hidden');
        if (window.graphEngine) window.graphEngine.clearHighlights();
    });

    async function handleQuery() {
        const val = queryInput.value.trim();
        if (!val) return;

        queryText.innerHTML = `<em>Thinking...</em> <i data-lucide="loader" class="spin" style="width:14px;height:14px;vertical-align:-3px;margin-left:4px;"></i>`;
        queryResult.classList.remove('hidden');
        lucide.createIcons();

        try {
            const response = await fetch('https://xfzrdrcbmdlklvxvsmer.supabase.co/functions/v1/chat', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhmenJkcmNibWRsa2x2eHZzbWVyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY0ODEwMTgsImV4cCI6MjA5MjA1NzAxOH0.jqeJkVijgDBSm3_wE-1Cw5Br6wFpxQYol_ZJccEJUIQ`
                },
                body: JSON.stringify({ query: val })
            });

            // Safely parse — response may be plain text on infra errors
            const rawText = await response.text();
            let data;
            try {
                data = JSON.parse(rawText);
            } catch {
                throw new Error(rawText.slice(0, 120) || `HTTP ${response.status}`);
            }

            if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
            if (!data.result)  throw new Error('Empty response from AI');

            let formattedText = data.result
                .replace(/\*\*(.*?)\*\*/g, '<strong class="text-cyan">$1</strong>')
                .replace(/`([^`]+)`/g, '<code style="font-family:var(--font-mono);background:rgba(0,212,255,0.1);padding:1px 5px;border-radius:4px;font-size:11px;">$1</code>')
                .replace(/\n/g, '<br>');
            queryText.innerHTML = formattedText;

            if (val.toLowerCase().includes('auth') && window.graphEngine) {
                window.graphEngine.highlightNodes(['src/auth/middleware.js', 'src/auth/utils.js']);
            }
        } catch (error) {
            queryText.innerHTML = `<span class="text-danger">⚠ ${error.message}</span>`;
        }
    }

    // ─── Voice Assistant (Web Speech API) ─────────────────────────────────────
    const btnVoiceMic = document.getElementById('btn-voice-mic');
    const voiceMicIcon = document.getElementById('voice-mic-icon');
    const voiceStatus = document.getElementById('voice-status');
    const voiceStatusText = document.getElementById('voice-status-text');

    if (btnVoiceMic) {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

        if (!SpeechRecognition) {
            // Browser doesn't support Web Speech API
            btnVoiceMic.title = 'Voice input not supported in this browser';
            btnVoiceMic.style.opacity = '0.3';
            btnVoiceMic.style.cursor = 'not-allowed';
            btnVoiceMic.addEventListener('click', () => {
                showToast('Voice input requires Chrome or Edge browser.', 'warn');
            });
        } else {
            let recognition = null;
            let isListening = false;

            function startListening() {
                recognition = new SpeechRecognition();
                recognition.continuous = false;
                recognition.interimResults = true;
                recognition.lang = 'en-US';

                recognition.onstart = () => {
                    isListening = true;
                    btnVoiceMic.classList.add('listening');
                    voiceMicIcon.setAttribute('data-lucide', 'mic-off');
                    lucide.createIcons({ el: btnVoiceMic });
                    voiceStatus.classList.remove('hidden');
                    voiceStatusText.textContent = 'Listening...';
                    queryInput.placeholder = '🎙 Speak your question...';
                };

                recognition.onresult = (event) => {
                    let transcript = '';
                    for (let i = event.resultIndex; i < event.results.length; i++) {
                        transcript += event.results[i][0].transcript;
                    }
                    queryInput.value = transcript;

                    // Check if final result
                    if (event.results[event.results.length - 1].isFinal) {
                        voiceStatusText.textContent = 'Processing...';
                        setTimeout(() => {
                            stopListening();
                            handleQuery();
                        }, 300);
                    }
                };

                recognition.onerror = (event) => {
                    stopListening();
                    if (event.error === 'not-allowed') {
                        showToast('Microphone access was denied. Please allow it in browser settings.', 'warn', 5000);
                    } else if (event.error === 'no-speech') {
                        showToast('No speech detected. Please try again.', 'info');
                    } else {
                        showToast(`Voice error: ${event.error}`, 'warn');
                    }
                };

                recognition.onend = () => {
                    if (isListening) stopListening();
                };

                recognition.start();
            }

            function stopListening() {
                isListening = false;
                btnVoiceMic.classList.remove('listening');
                voiceMicIcon.setAttribute('data-lucide', 'mic');
                lucide.createIcons({ el: btnVoiceMic });
                voiceStatus.classList.add('hidden');
                queryInput.placeholder = "Ask anything... e.g. 'Where is authentication handled?'";
                if (recognition) {
                    try { recognition.stop(); } catch(e) {}
                    recognition = null;
                }
            }

            btnVoiceMic.addEventListener('click', () => {
                if (isListening) {
                    stopListening();
                } else {
                    startListening();
                }
            });
        }
    }

    // ─── Learning Path Toggle (sync with global Learning Mode) ─────────────────
    const pathBtnBeginner = document.getElementById('path-btn-beginner');
    const pathBtnAdvanced = document.getElementById('path-btn-advanced');
    const pathBeginner = document.getElementById('path-beginner');
    const pathAdvanced = document.getElementById('path-advanced');

    function syncLearningPathUI(mode) {
        if (mode === 'beginner') {
            pathBtnBeginner.classList.add('active');
            pathBtnAdvanced.classList.remove('active');
            pathBeginner.classList.add('visible');
            pathAdvanced.classList.remove('visible');
        } else {
            pathBtnAdvanced.classList.add('active');
            pathBtnBeginner.classList.remove('active');
            pathAdvanced.classList.add('visible');
            pathBeginner.classList.remove('visible');
        }
    }

    pathBtnBeginner.addEventListener('click', () => {
        if (window.LearningMode) window.LearningMode.setMode('beginner');
        syncLearningPathUI('beginner');
    });

    pathBtnAdvanced.addEventListener('click', () => {
        if (window.LearningMode) window.LearningMode.setMode('advanced');
        syncLearningPathUI('advanced');
    });

    // ─── Global Learning Mode Segmented Control ──────────────────────────────
    const segBtnBeginner = document.getElementById('seg-btn-beginner');
    const segBtnAdvanced = document.getElementById('seg-btn-advanced');

    function syncSegmentedUI(mode) {
        if (mode === 'beginner') {
            segBtnBeginner.classList.add('active');
            segBtnAdvanced.classList.remove('active');
        } else {
            segBtnAdvanced.classList.add('active');
            segBtnBeginner.classList.remove('active');
        }
    }

    if (segBtnBeginner && segBtnAdvanced) {
        segBtnBeginner.addEventListener('click', () => {
            if (window.LearningMode) window.LearningMode.setMode('beginner');
        });
        segBtnAdvanced.addEventListener('click', () => {
            if (window.LearningMode) window.LearningMode.setMode('advanced');
        });
    }

    // Listen for global mode changes — sync all UI
    if (window.LearningMode) {
        window.LearningMode.onModeChange(({ mode }) => {
            syncSegmentedUI(mode);
            syncLearningPathUI(mode);
        });

        // Restore saved mode on load
        const savedMode = window.LearningMode.getMode();
        syncSegmentedUI(savedMode);
        syncLearningPathUI(savedMode);
    }

    // ─── Theme Toggle ─────────────────────────────────────────────────────────
    const themeToggle = document.getElementById('theme-toggle');
    if (themeToggle) {
        themeToggle.addEventListener('click', () => {
            const body = document.body;
            const icon = themeToggle.querySelector('i');
            const isDark = body.classList.contains('dark-theme');
            body.classList.toggle('dark-theme', !isDark);
            body.classList.toggle('light-theme', isDark);
            icon.setAttribute('data-lucide', isDark ? 'sun' : 'moon');
            lucide.createIcons();
            showToast(isDark ? 'Switched to Light Mode' : 'Switched to Dark Mode', 'info', 2000);
        });
    }

    // ─── Export PDF Buttons ───────────────────────────────────────────────────
    const btnExportPDF = document.getElementById('btn-export-pdf');
    if (btnExportPDF) {
        btnExportPDF.addEventListener('click', () => exportPDF('learning-path.pdf'));
    }

    const btnDownloadReport = document.getElementById('btn-download-report');
    if (btnDownloadReport) {
        btnDownloadReport.addEventListener('click', () => exportPDF('architectural-duel-report.pdf'));
    }

    // ─── Star on GitHub ───────────────────────────────────────────────────────
    const btnStarGitHub = document.getElementById('btn-star-github');
    if (btnStarGitHub) {
        btnStarGitHub.addEventListener('click', () => {
            window.open('https://github.com/', '_blank');
        });
    }

    // ─── Share Comparison ─────────────────────────────────────────────────────
    const btnShare = document.getElementById('btn-share-comparison');
    if (btnShare) {
        btnShare.addEventListener('click', async () => {
            const url = window.location.href;
            try {
                await navigator.clipboard.writeText(url);
                showToast('Comparison link copied to clipboard!', 'success');
            } catch {
                showToast('Share link: ' + url, 'info', 5000);
            }
        });
    }

    // ─── Comparison History ───────────────────────────────────────────────────
    const btnHistory = document.getElementById('btn-comparison-history');
    if (btnHistory) {
        btnHistory.addEventListener('click', () => {
            showToast('History feature coming soon — check back later!', 'info');
        });
    }

    // ─── New Comparison ───────────────────────────────────────────────────────
    const btnNewComparison = document.getElementById('btn-new-comparison');
    if (btnNewComparison) {
        btnNewComparison.addEventListener('click', () => switchView('view-compare-input'));
    }

    // ─── Slide Walkthrough (replaces old Line-by-Line Modal) ─────────────────
    const modalOverlay = document.getElementById('modal-overlay');
    const btnCloseModal = document.getElementById('btn-close-modal');

    function closeModal() {
        if (modalOverlay) modalOverlay.classList.add('hidden');
    }

    const btnLineByLine = document.getElementById('btn-line-by-line');
    if (btnLineByLine) {
        btnLineByLine.addEventListener('click', async () => {
            // Open the slide walkthrough instead of the old modal
            if (window.SlideWalkthrough && window.LearningMode) {
                const filePath = window.LearningMode.getCurrentFile();
                if (!filePath) {
                    showToast('Select a file first to start the walkthrough.', 'warn');
                    return;
                }

                // Try 1: Use code already loaded in the code viewer panel
                const codeLines = document.getElementById('code-lines');
                if (codeLines && codeLines.children.length > 0) {
                    const lines = [];
                    codeLines.querySelectorAll('.line-code').forEach(el => {
                        lines.push(el.textContent);
                    });
                    if (lines.length > 0) {
                        window.SlideWalkthrough.open(filePath, lines.join('\n'));
                        return;
                    }
                }

                // Try 2: Fetch from GitHub if repo metadata available
                try {
                    const repoData = window.mockRepoData;
                    if (repoData && repoData.meta) {
                        const { owner, repo, branch } = repoData.meta;
                        const url = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`;
                        const res = await fetch(url);
                        if (!res.ok) throw new Error(`HTTP ${res.status}`);
                        const content = await res.text();
                        window.SlideWalkthrough.open(filePath, content);
                    } else {
                        showToast('Load a repository first or select a file to view its code.', 'warn');
                    }
                } catch (err) {
                    showToast(`Could not fetch file: ${err.message}`, 'warn');
                }
            }
        });
    }

    if (btnCloseModal) btnCloseModal.addEventListener('click', closeModal);
    if (modalOverlay) {
        modalOverlay.addEventListener('click', (e) => {
            if (e.target === modalOverlay) closeModal();
        });
    }

    // Expose populateMetrics globally
    window.populateMetrics = populateMetrics;
});
