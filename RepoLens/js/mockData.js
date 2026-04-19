// mockData.js — Only important source files (no configs, docs, .yml, README, etc.)

const mockRepoData = {
    files: [
        { id: "src/index.js", type: "entry", complexity: "low", impact: 15, name: "index.js", path: "src/index.js" },
        { id: "src/app.js", type: "core", complexity: "med", impact: 45, name: "app.js", path: "src/app.js" },
        { id: "src/auth/middleware.js", type: "core", complexity: "critical", impact: 85, name: "middleware.js", path: "src/auth/middleware.js" },
        { id: "src/auth/utils.js", type: "utils", complexity: "low", impact: 20, name: "utils.js", path: "src/auth/utils.js" },
        { id: "src/api/users.js", type: "core", complexity: "high", impact: 60, name: "users.js", path: "src/api/users.js" },
        { id: "src/api/dashboard.js", type: "core", complexity: "med", impact: 40, name: "dashboard.js", path: "src/api/dashboard.js" },
        { id: "src/components/Header.js", type: "core", complexity: "low", impact: 10, name: "Header.js", path: "src/components/Header.js" },
        { id: "src/components/Sidebar.js", type: "core", complexity: "med", impact: 25, name: "Sidebar.js", path: "src/components/Sidebar.js" },
        { id: "src/utils/formatters.js", type: "utils", complexity: "low", impact: 50, name: "formatters.js", path: "src/utils/formatters.js" },
        { id: "src/config/constants.js", type: "utils", complexity: "low", impact: 95, name: "constants.js", path: "src/config/constants.js" },
    ],
    edges: [
        { source: "src/index.js", target: "src/app.js" },
        { source: "src/app.js", target: "src/config/constants.js" },
        { source: "src/app.js", target: "src/auth/middleware.js" },
        { source: "src/app.js", target: "src/components/Header.js" },
        { source: "src/app.js", target: "src/components/Sidebar.js" },
        { source: "src/api/users.js", target: "src/auth/middleware.js" },
        { source: "src/api/dashboard.js", target: "src/auth/middleware.js" },
        { source: "src/auth/middleware.js", target: "src/auth/utils.js" },
        { source: "src/auth/middleware.js", target: "src/config/constants.js" },
        { source: "src/components/Header.js", target: "src/utils/formatters.js" },
        { source: "src/components/Sidebar.js", target: "src/utils/formatters.js" },
        { source: "src/api/users.js", target: "src/utils/formatters.js" },
        { source: "src/api/dashboard.js", target: "src/utils/formatters.js" },
    ],
    details: {
        "src/index.js": { summary: "The main application entry point mapping the root DOM element." },
        "src/app.js": { summary: "Global app shell, imports major route handlers and layouts." },
        "src/auth/middleware.js": { summary: "Handles JWT token validation and role-based access control for API requests.", suggestion: "Consider splitting this file into smaller auth utilities" },
        "src/config/constants.js": { summary: "Contains environment variables and global configuration strings." },
        "src/utils/formatters.js": { summary: "String and date formatting utilities used throughout the UI." },
        "src/api/users.js": { summary: "Express route handlers for user CRUD operations." },
        "src/api/dashboard.js": { summary: "Dashboard data endpoints — depends on auth and formatting." },
        "src/auth/utils.js": { summary: "Authentication utility functions — token generation and validation." },
        "src/components/Header.js": { summary: "Top navigation bar component with user menu." },
        "src/components/Sidebar.js": { summary: "Side navigation panel with route links." },
    },

    // ── Impact analysis per file ─────────────────────────
    impact_analysis: [
        {
            file: "src/auth/middleware.js",
            impact: {
                direct: ["src/auth/utils.js", "src/config/constants.js"],
                indirect: ["src/api/users.js", "src/api/dashboard.js", "src/app.js"],
                total_affected_files: 5,
                impact_level: "CRITICAL"
            },
            summary: "Changing this file will directly affect authentication and indirectly impact user flows and routing logic."
        },
        {
            file: "src/utils/formatters.js",
            impact: {
                direct: [],
                indirect: ["src/components/Header.js", "src/components/Sidebar.js", "src/api/users.js", "src/api/dashboard.js"],
                total_affected_files: 4,
                impact_level: "HIGH"
            },
            summary: "Widely imported utility — changes here ripple across UI components and API handlers."
        },
        {
            file: "src/config/constants.js",
            impact: {
                direct: [],
                indirect: ["src/app.js", "src/auth/middleware.js"],
                total_affected_files: 2,
                impact_level: "HIGH"
            },
            summary: "Global configuration consumed by the app shell and auth layer."
        },
        {
            file: "src/app.js",
            impact: {
                direct: ["src/config/constants.js", "src/auth/middleware.js", "src/components/Header.js", "src/components/Sidebar.js"],
                indirect: [],
                total_affected_files: 4,
                impact_level: "HIGH"
            },
            summary: "Core app shell — orchestrates routing and imports all major modules."
        },
        {
            file: "src/index.js",
            impact: {
                direct: ["src/app.js"],
                indirect: [],
                total_affected_files: 1,
                impact_level: "LOW"
            },
            summary: "Entry point — only bootstraps the app module."
        },
        {
            file: "src/api/users.js",
            impact: {
                direct: ["src/auth/middleware.js", "src/utils/formatters.js"],
                indirect: [],
                total_affected_files: 2,
                impact_level: "MEDIUM"
            },
            summary: "User CRUD endpoints — depends on auth and formatting utilities."
        },
        {
            file: "src/api/dashboard.js",
            impact: {
                direct: ["src/auth/middleware.js", "src/utils/formatters.js"],
                indirect: [],
                total_affected_files: 2,
                impact_level: "MEDIUM"
            },
            summary: "Dashboard data endpoints — depends on auth and formatting."
        },
        {
            file: "src/auth/utils.js",
            impact: {
                direct: [],
                indirect: ["src/auth/middleware.js"],
                total_affected_files: 1,
                impact_level: "LOW"
            },
            summary: "Auth helper functions used by the middleware layer."
        },
        {
            file: "src/components/Header.js",
            impact: {
                direct: ["src/utils/formatters.js"],
                indirect: [],
                total_affected_files: 1,
                impact_level: "LOW"
            },
            summary: "Top navigation bar — depends on formatting utils."
        },
        {
            file: "src/components/Sidebar.js",
            impact: {
                direct: ["src/utils/formatters.js"],
                indirect: [],
                total_affected_files: 1,
                impact_level: "LOW"
            },
            summary: "Side navigation panel — depends on formatting utils."
        }
    ]
};

window.mockRepoData = mockRepoData;
