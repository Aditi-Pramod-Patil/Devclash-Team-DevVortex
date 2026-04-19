// ─── slideWalkthrough.js — Interactive Slide-Based Code Walkthrough ───────────

(function () {
    'use strict';

    const SUPABASE_URL = 'https://xfzrdrcbmdlklvxvsmer.supabase.co';
    const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhmenJkcmNibWRsa2x2eHZzbWVyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY0ODEwMTgsImV4cCI6MjA5MjA1NzAxOH0.jqeJkVijgDBSm3_wE-1Cw5Br6wFpxQYol_ZJccEJUIQ';

    // ─── Slide Chunking ──────────────────────────────────────────────────────
    // Splits code lines into logical groups of 2–6 lines.
    // Blank/comment-only lines attach to the next meaningful code block.
    function chunkLines(lines) {
        const chunks = [];
        let buffer = [];
        let bufferStart = 0;

        function flushBuffer() {
            if (buffer.length > 0) {
                chunks.push({
                    lineStart: bufferStart + 1,   // 1-indexed
                    lineEnd: bufferStart + buffer.length,
                    code: buffer.join('\n'),
                    explanation: null,
                    tip: null,
                    loading: false
                });
                buffer = [];
            }
        }

        for (let i = 0; i < lines.length; i++) {
            if (buffer.length === 0) bufferStart = i;
            buffer.push(lines[i]);

            const trimmed = lines[i].trim();
            const isBlank = trimmed.length === 0;
            const isComment = trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('/*') || trimmed.startsWith('*');

            // If we hit the target chunk size and next line is meaningful, flush
            if (buffer.length >= 4 && !isBlank && !isComment) {
                // Look ahead: if next line starts a new logical block, flush now
                const nextTrimmed = (lines[i + 1] || '').trim();
                const nextIsBlank = nextTrimmed.length === 0;
                const nextIsNewBlock = nextIsBlank ||
                    nextTrimmed.startsWith('function ') ||
                    nextTrimmed.startsWith('async ') ||
                    nextTrimmed.startsWith('class ') ||
                    nextTrimmed.startsWith('const ') ||
                    nextTrimmed.startsWith('let ') ||
                    nextTrimmed.startsWith('export ') ||
                    nextTrimmed.startsWith('import ') ||
                    nextTrimmed.startsWith('//') ||
                    nextTrimmed.startsWith('/**');

                if (nextIsNewBlock || buffer.length >= 6) {
                    flushBuffer();
                }
            }

            // Force flush at 6 lines
            if (buffer.length >= 6) {
                flushBuffer();
            }
        }

        flushBuffer();

        // Merge any trailing tiny chunk (1 line) with the previous one
        if (chunks.length > 1) {
            const last = chunks[chunks.length - 1];
            const codeLines = last.code.split('\n');
            if (codeLines.length === 1 && codeLines[0].trim().length < 4) {
                const prev = chunks[chunks.length - 2];
                prev.code += '\n' + last.code;
                prev.lineEnd = last.lineEnd;
                chunks.pop();
            }
        }

        return chunks;
    }

    // ─── Syntax Highlighter (reuse from codeviewer) ──────────────────────────
    function highlightCode(text) {
        const lines = text.split('\n');
        return lines.map(line => {
            let result = line
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');

            // Comments
            result = result.replace(/(\/\/.*|#.*)/g, '<span class="code-cm">$1</span>');
            // Strings
            result = result.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/g, '<span class="code-str">$1</span>');
            // Keywords
            result = result.replace(/\b(const|let|var|function|return|if|else|for|while|import|export|from|class|new|this|async|await|try|catch|throw|default|switch|case|break|continue|typeof|instanceof|in|of|def|self|True|False|None|print|lambda|yield|module|require)\b/g, '<span class="code-kw">$1</span>');
            // Numbers
            result = result.replace(/\b(\d+\.?\d*)\b/g, '<span class="code-num">$1</span>');

            return result;
        }).join('\n');
    }

    // ─── AI Explanation Generator ────────────────────────────────────────────
    async function fetchExplanation(chunk, filePath, allLines, mode) {
        const isBeginner = mode === 'beginner';

        const promptBeginner = `You are a friendly coding tutor. Explain this code snippet to a complete beginner.

File: ${filePath}
Lines ${chunk.lineStart}–${chunk.lineEnd}:
\`\`\`
${chunk.code}
\`\`\`

Rules:
- Explain what EACH line does in simple words
- Explain WHY it's used
- Give a real-world analogy if possible
- Avoid jargon — explain like talking to a 12 year old
- Keep it under 120 words
- Use bullet points for each line
- If there's a common mistake beginners make here, add a "💡 Tip:" at the end

Reply in plain text only (no markdown code blocks).`;

        const promptAdvanced = `You are a senior software engineer reviewing code. Analyze this snippet with technical depth.

File: ${filePath}
Lines ${chunk.lineStart}–${chunk.lineEnd}:
\`\`\`
${chunk.code}
\`\`\`

Cover:
- Design patterns used
- Performance implications
- Potential edge cases or bugs
- Better alternatives if any exist
- Security considerations if relevant
- Keep it under 150 words
- Use bullet points
- If there's a critical concern, add a "⚠ Warning:" at the end

Reply in plain text only (no markdown code blocks).`;

        try {
            const res = await fetch(`${SUPABASE_URL}/functions/v1/chat`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
                },
                body: JSON.stringify({
                    query: isBeginner ? promptBeginner : promptAdvanced
                })
            });

            const data = await res.json();
            const explanation = data.result || data.error || 'Could not generate explanation.';

            // Extract tip/warning from the explanation
            let tip = null;
            let mainText = explanation;

            const tipMatch = explanation.match(/💡\s*Tip:\s*(.*?)(?=$|\n⚠)/s);
            const warnMatch = explanation.match(/⚠\s*Warning:\s*(.*?)$/s);

            if (tipMatch) {
                tip = { type: 'tip', text: tipMatch[1].trim() };
                mainText = explanation.replace(tipMatch[0], '').trim();
            }
            if (warnMatch) {
                tip = { type: 'warning', text: warnMatch[1].trim() };
                mainText = explanation.replace(warnMatch[0], '').trim();
            }

            return { explanation: mainText, tip };
        } catch (err) {
            return {
                explanation: getLocalFallback(chunk.code),
                tip: null
            };
        }
    }

    // ─── Fallback for offline / error ────────────────────────────────────────
    function getLocalFallback(code) {
        const lines = code.split('\n').filter(l => l.trim().length > 0);
        return lines.map(line => {
            const t = line.trim();
            if (t.startsWith('import ') || t.startsWith('from ')) return '• Imports a module or function from another file.';
            if (t.startsWith('export '))        return '• Makes this available to other files.';
            if (t.match(/^(const|let|var)\s/))  return '• Declares a variable to store data.';
            if (t.match(/^(function|async)\s/)) return '• Defines a reusable function.';
            if (t.startsWith('return '))        return '• Returns a value from this function.';
            if (t.startsWith('if '))            return '• Checks a condition before running code.';
            if (t.includes('=>'))               return '• Defines an arrow function.';
            if (t === '{' || t === '}')          return '• Block boundary — groups code together.';
            return '• ' + t.slice(0, 40) + (t.length > 40 ? '...' : '');
        }).join('\n');
    }

    // ─── Modal DOM ───────────────────────────────────────────────────────────
    let modalEl, slideCodeEl, slideExplainEl, slideTipEl,
        progressEl, progressBarEl, prevBtn, nextBtn,
        slideFilenameEl, slideLangEl, slideLineRangeEl;
    let currentSlides = [];
    let isOpen = false;
    let prefetchController = null;

    function initDOM() {
        modalEl         = document.getElementById('slide-walkthrough-overlay');
        slideCodeEl     = document.getElementById('slide-code-content');
        slideExplainEl  = document.getElementById('slide-explanation');
        slideTipEl      = document.getElementById('slide-tip');
        progressEl      = document.getElementById('slide-progress-text');
        progressBarEl   = document.getElementById('slide-progress-fill');
        prevBtn         = document.getElementById('slide-btn-prev');
        nextBtn         = document.getElementById('slide-btn-next');
        slideFilenameEl = document.getElementById('slide-filename');
        slideLangEl     = document.getElementById('slide-lang-badge');
        slideLineRangeEl = document.getElementById('slide-line-range');
    }

    // ─── Open Walkthrough ────────────────────────────────────────────────────
    async function openWalkthrough(filePath, fileContent) {
        if (!modalEl) initDOM();
        if (!modalEl) return;

        const mode = window.LearningMode.getMode();
        window.LearningMode.setCurrentFile(filePath);

        // Split into lines
        const lines = fileContent.split('\n');

        // Check cache for chunks
        let slides = window.LearningMode.getCachedSlides(filePath, mode);
        if (!slides || slides.length === 0) {
            slides = chunkLines(lines);
            window.LearningMode.cacheSlideStructure(filePath, mode, slides);
        }

        currentSlides = slides;

        // Set header info
        slideFilenameEl.textContent = filePath;
        const ext = filePath.split('.').pop().toLowerCase();
        const langMap = { js: 'JavaScript', ts: 'TypeScript', py: 'Python', jsx: 'JSX', tsx: 'TSX', json: 'JSON', css: 'CSS', html: 'HTML', go: 'Go', rs: 'Rust' };
        slideLangEl.textContent = langMap[ext] || ext.toUpperCase();

        // Show modal
        modalEl.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
        isOpen = true;

        // Render first slide
        window.LearningMode.setSlideIndex(0);
        await renderSlide(0);

        // Prefetch slide 1
        prefetchSlide(1);
    }

    function closeWalkthrough() {
        if (!modalEl) return;
        modalEl.classList.add('hidden');
        document.body.style.overflow = '';
        isOpen = false;
        if (prefetchController) {
            prefetchController.abort();
            prefetchController = null;
        }
    }

    // ─── Render Slide ────────────────────────────────────────────────────────
    async function renderSlide(index) {
        if (index < 0 || index >= currentSlides.length) return;

        const slide = currentSlides[index];
        const mode = window.LearningMode.getMode();
        const filePath = window.LearningMode.getCurrentFile();

        // Animate out
        const slideBody = document.getElementById('slide-body-content');
        slideBody.classList.add('slide-exit');
        await new Promise(r => setTimeout(r, 150));

        // Update code display with line numbers
        const codeLines = slide.code.split('\n');
        const numberedCode = codeLines.map((line, i) => {
            const lineNum = slide.lineStart + i;
            return `<span class="slide-line"><span class="slide-line-num">${lineNum}</span><span class="slide-line-code">${highlightCode(line)}</span></span>`;
        }).join('\n');

        slideCodeEl.innerHTML = numberedCode;
        slideLineRangeEl.textContent = `Lines ${slide.lineStart}–${slide.lineEnd}`;

        // Update progress
        progressEl.textContent = `${index + 1} / ${currentSlides.length}`;
        const pct = ((index + 1) / currentSlides.length) * 100;
        progressBarEl.style.width = pct + '%';

        // Button states
        prevBtn.disabled = index === 0;
        nextBtn.disabled = index === currentSlides.length - 1;

        // Check for cached explanation
        if (slide.explanation) {
            slideExplainEl.innerHTML = formatExplanation(slide.explanation);
            renderTip(slide.tip);
        } else {
            // Show loading state
            slideExplainEl.innerHTML = '<div class="slide-loading"><span class="slide-loading-dot"></span><span class="slide-loading-dot"></span><span class="slide-loading-dot"></span><span class="slide-loading-label">Generating explanation...</span></div>';
            slideTipEl.classList.add('hidden');

            // Fetch AI explanation
            const result = await fetchExplanation(slide, filePath, null, mode);
            slide.explanation = result.explanation;
            slide.tip = result.tip;

            // Cache it
            window.LearningMode.cacheSlide(filePath, mode, index, slide);

            // Only update if we're still on this slide
            if (window.LearningMode.getSlideIndex() === index) {
                slideExplainEl.innerHTML = formatExplanation(result.explanation);
                renderTip(result.tip);
            }
        }

        // Animate in
        slideBody.classList.remove('slide-exit');
        slideBody.classList.add('slide-enter');
        setTimeout(() => slideBody.classList.remove('slide-enter'), 300);

        // Prefetch next slide
        prefetchSlide(index + 1);
    }

    function formatExplanation(text) {
        if (!text) return '';
        return text
            .replace(/\n/g, '<br>')
            .replace(/•\s/g, '<span class="slide-bullet">›</span> ')
            .replace(/`([^`]+)`/g, '<code class="slide-inline-code">$1</code>')
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    }

    function renderTip(tip) {
        if (!tip) {
            slideTipEl.classList.add('hidden');
            return;
        }
        slideTipEl.classList.remove('hidden');
        const icon = tip.type === 'warning' ? 'alert-triangle' : 'lightbulb';
        const cls = tip.type === 'warning' ? 'slide-tip-warning' : 'slide-tip-info';
        slideTipEl.className = `slide-tip-box ${cls}`;
        slideTipEl.innerHTML = `<i data-lucide="${icon}" style="width:14px;height:14px;flex-shrink:0;"></i><span>${tip.text}</span>`;
        if (window.lucide) lucide.createIcons({ el: slideTipEl });
    }

    // ─── Prefetch Next Slide ─────────────────────────────────────────────────
    async function prefetchSlide(index) {
        if (index < 0 || index >= currentSlides.length) return;
        const slide = currentSlides[index];
        if (slide.explanation) return; // Already cached

        const mode = window.LearningMode.getMode();
        const filePath = window.LearningMode.getCurrentFile();

        const result = await fetchExplanation(slide, filePath, null, mode);
        slide.explanation = result.explanation;
        slide.tip = result.tip;
        window.LearningMode.cacheSlide(filePath, mode, index, slide);
    }

    // ─── Navigation ──────────────────────────────────────────────────────────
    function nextSlide() {
        const idx = window.LearningMode.getSlideIndex();
        if (idx < currentSlides.length - 1) {
            const newIdx = idx + 1;
            window.LearningMode.setSlideIndex(newIdx);
            renderSlide(newIdx);
        }
    }

    function prevSlide() {
        const idx = window.LearningMode.getSlideIndex();
        if (idx > 0) {
            const newIdx = idx - 1;
            window.LearningMode.setSlideIndex(newIdx);
            renderSlide(newIdx);
        }
    }

    // ─── Keyboard Support ────────────────────────────────────────────────────
    document.addEventListener('keydown', (e) => {
        if (!isOpen) return;

        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            e.preventDefault();
            nextSlide();
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            e.preventDefault();
            prevSlide();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            closeWalkthrough();
        }
    });

    // ─── Init DOM Event Listeners ────────────────────────────────────────────
    document.addEventListener('DOMContentLoaded', () => {
        initDOM();

        if (prevBtn) prevBtn.addEventListener('click', prevSlide);
        if (nextBtn) nextBtn.addEventListener('click', nextSlide);

        // Close button
        const closeBtn = document.getElementById('slide-btn-close');
        if (closeBtn) closeBtn.addEventListener('click', closeWalkthrough);

        // Click overlay to close
        if (modalEl) {
            modalEl.addEventListener('click', (e) => {
                if (e.target === modalEl) closeWalkthrough();
            });
        }

        // Listen for mode changes — clear current slide explanation if mode changed
        window.LearningMode.onModeChange(({ mode }) => {
            if (isOpen && currentSlides.length > 0) {
                // Re-chunk with new mode — invalidate explanations
                const filePath = window.LearningMode.getCurrentFile();
                let slides = window.LearningMode.getCachedSlides(filePath, mode);
                if (!slides) {
                    // Reuse the same chunks but clear explanations
                    slides = currentSlides.map(s => ({
                        ...s,
                        explanation: null,
                        tip: null,
                        loading: false
                    }));
                    window.LearningMode.cacheSlideStructure(filePath, mode, slides);
                }
                currentSlides = slides;
                renderSlide(window.LearningMode.getSlideIndex());
            }
        });
    });

    // ─── Public API ──────────────────────────────────────────────────────────
    window.SlideWalkthrough = {
        open: openWalkthrough,
        close: closeWalkthrough,
        next: nextSlide,
        prev: prevSlide
    };
})();
