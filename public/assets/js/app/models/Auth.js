import { createCache } from "#create-cache.js";
import { HTTPClient } from "#raw-fetch.js";

// 1. Configuration
const API_URL = "http://localhost:3000";
export const http = new HTTPClient(API_URL);

// 2. Create Persistent Store
const authStore = createCache({
    persist: true,
    persistKey: "auth_v2", 
    ttl: 0 // Never expire automatically (we handle logout manually)
});

// 3. Define Signals (Selectors)
const token = authStore.select("token");
const user = authStore.select("user");
const isLoggedIn = authStore.select("isLoggedIn");

// 4. Ensure Defaults
if (token() === undefined) authStore.set("token", null);
if (isLoggedIn() === undefined) authStore.set("isLoggedIn", false);

// --- 🔥 KEY UPGRADE: HTTP INTERCEPTOR ---
// Automatically attach token to ALL outgoing requests made with 'http'
http.interceptors.request.use((req) => {
    const currentToken = token(); // Read latest value from signal
    if (currentToken) {
        req.options.headers = {
            ...req.options.headers,
            'Authorization': `Bearer ${currentToken}`
        };
    }
    return req;
});

// --- ACTIONS ---

async function fetchUser() {
    if (!token()) return;

    try {
        // No need to manually attach headers anymore! The interceptor handles it.
        const response = await http.get('/auth/me');
        const data = await response.json();
        
        if (response.ok) {
            authStore.set("user", data.user);
            authStore.set("isLoggedIn", true);
        } else {
            logout(); 
        }
    } catch (e) {
        console.error("Auth Check Failed:", e);
        logout();
    }
}

function login(newToken, userData) {
    authStore.set("token", newToken);
    authStore.set("isLoggedIn", true);
    
    if (userData) {
        authStore.set("user", userData);
    } else {
        fetchUser();
    }
}

function logout() {
    authStore.set("token", null);
    authStore.set("user", null);
    authStore.set("isLoggedIn", false);
    
    // Optional: Clear any other sensitive stores
    // todoStore.clear(); 

    window.history.pushState({}, "", "/login");
    window.dispatchEvent(new PopStateEvent('popstate'));
}

// 5. Hydration / Boot Logic
if (token()) {
    if (!isLoggedIn()) authStore.set("isLoggedIn", true);
    fetchUser();
}

// 6. Export Public Interface
export const authState = {
    token,
    user,
    isLoggedIn,
    login,
    logout,
    fetchUser
};

// Helper for controllers to inject auth state into views easily
export const withAuth = (data = {}) => ({
    ...data,
    $auth: {
        user: user(),
        isLoggedIn: isLoggedIn(),
        token: token()
    }
});