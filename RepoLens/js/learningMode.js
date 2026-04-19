// ─── learningMode.js — Global Learning Mode State Manager ─────────────────────

(function () {
    'use strict';

    const STORAGE_KEY = 'repolens_learning_mode';

    // ─── State ────────────────────────────────────────────────────────────────
    const state = {
        currentMode: localStorage.getItem(STORAGE_KEY) || 'beginner',
        currentFile: null,
        currentSlideIndex: 0,
        slidesCache: {}   // slidesCache[filePath][mode] = [slide, ...]
    };

    // ─── Subscribers ──────────────────────────────────────────────────────────
    const listeners = {
        modeChange: [],
        fileChange: [],
        slideChange: []
    };

    function emit(event, data) {
        (listeners[event] || []).forEach(fn => {
            try { fn(data); } catch (e) { console.error(`[LearningMode] Listener error:`, e); }
        });
    }

    // ─── Public API ───────────────────────────────────────────────────────────
    const LearningMode = {
        // Getters
        getMode()          { return state.currentMode; },
        getCurrentFile()   { return state.currentFile; },
        getSlideIndex()    { return state.currentSlideIndex; },

        // Get cached slides for a file + mode
        getCachedSlides(filePath, mode) {
            mode = mode || state.currentMode;
            return (state.slidesCache[filePath] && state.slidesCache[filePath][mode]) || null;
        },

        // Cache a single slide's explanation
        cacheSlide(filePath, mode, index, slideData) {
            if (!state.slidesCache[filePath]) state.slidesCache[filePath] = {};
            if (!state.slidesCache[filePath][mode]) state.slidesCache[filePath][mode] = [];
            state.slidesCache[filePath][mode][index] = slideData;
        },

        // Cache the full slides array (code chunks without explanations)
        cacheSlideStructure(filePath, mode, slides) {
            if (!state.slidesCache[filePath]) state.slidesCache[filePath] = {};
            state.slidesCache[filePath][mode] = slides;
        },

        // Set mode
        setMode(mode) {
            if (mode !== 'beginner' && mode !== 'advanced') return;
            if (mode === state.currentMode) return;
            state.currentMode = mode;
            localStorage.setItem(STORAGE_KEY, mode);
            emit('modeChange', { mode });
        },

        // Set current file
        setCurrentFile(filePath) {
            state.currentFile = filePath;
            state.currentSlideIndex = 0;
            emit('fileChange', { filePath });
        },

        // Set slide index
        setSlideIndex(index) {
            state.currentSlideIndex = index;
            emit('slideChange', { index, filePath: state.currentFile });
        },

        // Event subscriptions
        onModeChange(fn)  { listeners.modeChange.push(fn); },
        onFileChange(fn)  { listeners.fileChange.push(fn); },
        onSlideChange(fn) { listeners.slideChange.push(fn); },

        // Convenience: check mode
        isBeginner() { return state.currentMode === 'beginner'; },
        isAdvanced() { return state.currentMode === 'advanced'; }
    };

    // Expose globally
    window.LearningMode = LearningMode;
})();
