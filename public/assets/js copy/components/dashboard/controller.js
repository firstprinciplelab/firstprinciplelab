import { createModel } from './model.js';
import renderView from './view.js';
import styles from './styles.js';

export default ({ el, $, html, signal, cache, socket }) => {

    // --- 1. SECURITY GATE ---
    // Check if user has a token. If not, kick them out.
    const token = cache.get('auth_token');

    if (!token) {
        console.warn("⛔ [Dashboard] Access Denied. No token found.");

        // Redirect logic
        window.location.href = '/login';
        return; // Stop execution
    }

    // --- 2. INITIALIZE ---
    const model = createModel({ signal, cache });

    // Load User Data (Hydrate from Cache)
    const savedUser = cache.get('user_data');
    if (savedUser) {
        model.setUser(savedUser);
    } else {
        model.setUser({ name: 'Guest User' });
    }

    // --- 3. LIVE SOCKETS ---
    console.log("🔌 [Dashboard] Listening for updates...");

    // A. Simulate "System Online" event after 1 second
    setTimeout(() => {
        model.setStatus('Online');
        socket.emit('user_active', { id: savedUser?.id });
    }, 1000);

    // B. Listen for real notifications (If you emit them from server)
    socket.on('notification', (data) => {
        const current = model.notifications();
        model.notifications.set(current + 1);
    });

    // --- 4. RENDER ---
    const template = renderView({
        html,
        ...model, // Spread user, systemStatus, notifications
        logout: model.logout
    });

    // --- 5. MOUNT ---
    $(el).empty().append(template);

    // Inject CSS safely
    const styleTag = document.createElement('style');
    styleTag.textContent = styles;
    el.appendChild(styleTag);
};
