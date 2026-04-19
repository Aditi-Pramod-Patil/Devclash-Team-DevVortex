// ─── RepoLens Auth System ─────────────────────────────────────────────────────
const SUPABASE_URL = 'https://xfzrdrcbmdlklvxvsmer.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhmenJkcmNibWRsa2x2eHZzbWVyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY0ODEwMTgsImV4cCI6MjA5MjA1NzAxOH0.jqeJkVijgDBSm3_wE-1Cw5Br6wFpxQYol_ZJccEJUIQ';

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

document.addEventListener('DOMContentLoaded', () => {
    // ─── Elements ─────────────────────────────────────────────────────────────
    const signinView   = document.getElementById('view-auth-signin');
    const signupView   = document.getElementById('view-auth-signup');
    const landingView  = document.getElementById('view-landing');
    const btnSigninNav = document.getElementById('btn-signin-nav');
    const btnSignupNav = document.getElementById('btn-signup-nav');
    const btnLogout    = document.getElementById('btn-logout');
    const linkToSignup = document.getElementById('link-to-signup');
    const linkToSignin = document.getElementById('link-to-signin');

    // ─── View Helpers ─────────────────────────────────────────────────────────
    function showAuthView(which) {
        // Hide everything
        [signinView, signupView, landingView].forEach(v => {
            if (v) { v.classList.add('hidden'); v.classList.remove('active'); }
        });
        const dashboard = document.getElementById('view-dashboard');
        const compareInput = document.getElementById('view-compare-input');
        const compare = document.getElementById('view-compare');
        const history = document.getElementById('view-history');
        if (dashboard) { dashboard.classList.add('hidden'); dashboard.classList.remove('active'); }
        if (compareInput) { compareInput.classList.add('hidden'); compareInput.classList.remove('active'); }
        if (compare) { compare.classList.add('hidden'); compare.classList.remove('active'); }
        if (history) { history.classList.add('hidden'); history.classList.remove('active'); }

        if (which === 'signin' && signinView) { signinView.classList.remove('hidden'); signinView.classList.add('active'); }
        if (which === 'signup' && signupView) { signupView.classList.remove('hidden'); signupView.classList.add('active'); }
        lucide.createIcons();
    }

    // ─── Nav button clicks ────────────────────────────────────────────────────
    if (btnSigninNav) btnSigninNav.addEventListener('click', () => showAuthView('signin'));
    if (btnSignupNav) btnSignupNav.addEventListener('click', () => showAuthView('signup'));
    if (linkToSignup) linkToSignup.addEventListener('click', (e) => { e.preventDefault(); showAuthView('signup'); });
    if (linkToSignin) linkToSignin.addEventListener('click', (e) => { e.preventDefault(); showAuthView('signin'); });

    // ─── Sign In ──────────────────────────────────────────────────────────────
    const btnSignin = document.getElementById('btn-auth-signin');
    if (btnSignin) {
        btnSignin.addEventListener('click', async () => {
            const email = document.getElementById('auth-signin-email').value.trim();
            const password = document.getElementById('auth-signin-password').value;
            if (!email || !password) { showToast('Please fill in all fields.', 'warn'); return; }

            btnSignin.disabled = true;
            btnSignin.textContent = 'Signing in...';
            try {
                const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
                if (error) throw error;
                showToast('Welcome back! 🚀', 'success');
            } catch (err) {
                showToast(err.message || 'Sign in failed', 'warn');
            } finally {
                btnSignin.disabled = false;
                btnSignin.textContent = 'Sign In';
            }
        });
    }

    // ─── Sign Up ──────────────────────────────────────────────────────────────
    const btnSignup = document.getElementById('btn-auth-signup');
    if (btnSignup) {
        btnSignup.addEventListener('click', async () => {
            const name     = document.getElementById('auth-signup-name').value.trim();
            const email    = document.getElementById('auth-signup-email').value.trim();
            const password = document.getElementById('auth-signup-password').value;
            const confirm  = document.getElementById('auth-signup-confirm').value;
            const terms    = document.getElementById('auth-terms').checked;

            if (!email || !password) { showToast('Please fill in email and password.', 'warn'); return; }
            if (password !== confirm)  { showToast('Passwords do not match.', 'warn'); return; }
            if (password.length < 8)   { showToast('Password must be at least 8 characters.', 'warn'); return; }
            if (!terms)                { showToast('Please accept the Terms of Service.', 'warn'); return; }

            btnSignup.disabled = true;
            btnSignup.textContent = 'Creating account...';
            try {
                const { error } = await supabaseClient.auth.signUp({
                    email,
                    password,
                    options: { data: { full_name: name } }
                });
                if (error) throw error;
                showToast('Account created! Check your email to confirm. ✉️', 'success', 5000);
            } catch (err) {
                showToast(err.message || 'Sign up failed', 'warn');
            } finally {
                btnSignup.disabled = false;
                btnSignup.textContent = 'Create Account';
            }
        });
    }

    // ─── Google OAuth ─────────────────────────────────────────────────────────
    const btnGoogle = document.getElementById('btn-google-auth');
    if (btnGoogle) {
        btnGoogle.addEventListener('click', async () => {
            try {
                const { error } = await supabaseClient.auth.signInWithOAuth({
                    provider: 'google',
                    options: { redirectTo: window.location.origin }
                });
                if (error) throw error;
            } catch (err) {
                showToast(err.message || 'Google login failed', 'warn');
            }
        });
    }

    // ─── GitHub OAuth ─────────────────────────────────────────────────────────
    const btnGithub = document.getElementById('btn-github-auth');
    if (btnGithub) {
        btnGithub.addEventListener('click', async () => {
            try {
                const { error } = await supabaseClient.auth.signInWithOAuth({
                    provider: 'github',
                    options: { redirectTo: window.location.origin }
                });
                if (error) throw error;
            } catch (err) {
                showToast(err.message || 'GitHub login failed', 'warn');
            }
        });
    }

    // ─── Logout ───────────────────────────────────────────────────────────────
    const handleLogoutClick = async (e) => {
        if (e) e.preventDefault();
        const profileDropdown = document.getElementById('profile-dropdown-menu');
        const avatarBtn = document.getElementById('profile-avatar-btn');
        if (profileDropdown) profileDropdown.classList.remove('show');
        if (avatarBtn) avatarBtn.setAttribute('aria-expanded', 'false');
        
        await supabaseClient.auth.signOut();
        showToast('Logged out successfully.', 'info');
    };

    if (btnLogout) btnLogout.addEventListener('click', handleLogoutClick);
    
    // New Dropdown Logout
    const btnLogoutDropdown = document.getElementById('btn-logout-dropdown');
    if (btnLogoutDropdown) btnLogoutDropdown.addEventListener('click', handleLogoutClick);

    // Landing Page Auth Buttons
    const btnLandingSignin = document.getElementById('btn-landing-signin');
    const btnLandingSignout = document.getElementById('btn-landing-signout');

    if (btnLandingSignin) {
        btnLandingSignin.addEventListener('click', () => {
            showAuthView('signin');
        });
    }

    if (btnLandingSignout) {
        btnLandingSignout.addEventListener('click', handleLogoutClick);
    }

    // ─── Auth state management ────────────────────────────────────────────────
    function updateUIForAuth(session) {
        const signInNav = document.getElementById('btn-signin-nav');
        const signUpNav = document.getElementById('btn-signup-nav');
        const logoutBtn = document.getElementById('btn-logout');

        if (session) {
            // Logged in → show landing, hide auth views, show dropdown, show landing signout
            if (signinView)  { signinView.classList.add('hidden'); signinView.classList.remove('active'); }
            if (signupView)  { signupView.classList.add('hidden'); signupView.classList.remove('active'); }
            if (landingView) { landingView.classList.remove('hidden'); landingView.classList.add('active'); }
            if (signInNav)   signInNav.classList.add('hidden');
            if (signUpNav)   signUpNav.classList.add('hidden');
            
            const profileContainer = document.getElementById('profile-dropdown-container');
            if (profileContainer) profileContainer.classList.remove('hidden');
            
            const btnLandingSignin = document.getElementById('btn-landing-signin');
            const btnLandingSignout = document.getElementById('btn-landing-signout');
            if (btnLandingSignin) btnLandingSignin.classList.add('hidden');
            if (btnLandingSignout) btnLandingSignout.classList.remove('hidden');
            
        } else {
            // Logged out → show landing, hide auth views, hide dropdown, show landing signin
            if (signinView)  { signinView.classList.add('hidden'); signinView.classList.remove('active'); }
            if (signupView)  { signupView.classList.add('hidden'); signupView.classList.remove('active'); }
            if (landingView) { landingView.classList.remove('hidden'); landingView.classList.add('active'); }
            if (signInNav)   signInNav.classList.remove('hidden');
            if (signUpNav)   signUpNav.classList.remove('hidden');
            
            const profileContainer = document.getElementById('profile-dropdown-container');
            if (profileContainer) profileContainer.classList.add('hidden');
            
            const btnLandingSignin = document.getElementById('btn-landing-signin');
            const btnLandingSignout = document.getElementById('btn-landing-signout');
            if (btnLandingSignin) btnLandingSignin.classList.remove('hidden');
            if (btnLandingSignout) btnLandingSignout.classList.add('hidden');

            const dashboard    = document.getElementById('view-dashboard');
            const compareInput = document.getElementById('view-compare-input');
            const compare      = document.getElementById('view-compare');
            if (dashboard)    { dashboard.classList.add('hidden'); dashboard.classList.remove('active'); }
            if (compareInput) { compareInput.classList.add('hidden'); compareInput.classList.remove('active'); }
            if (compare)      { compare.classList.add('hidden'); compare.classList.remove('active'); }
            // Note: view-history is NOT hidden here — it's accessible without login (localStorage-based)
        }
        lucide.createIcons();
    }

    // Initial check
    supabaseClient.auth.getSession().then(({ data: { session } }) => {
        updateUIForAuth(session);
    });

    // Live listener
    supabaseClient.auth.onAuthStateChange((_event, session) => {
        updateUIForAuth(session);
    });
});
