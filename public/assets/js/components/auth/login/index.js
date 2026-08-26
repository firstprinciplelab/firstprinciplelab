// resources/assets/js/components/auth/login/index.js
import { createModel } from './model.js';
import renderView from './view.js';

export default ({ el, $, html, signal, computed, http, cache }) => {

    // 1. Initialize Model
    const model = createModel({ signal, computed });

    // 2. Controller Action: Login
    const attemptLogin = async (e) => {
        e.preventDefault();
        if (!model.isValid()) return;

        model.isSubmitting.set(true);

        try {
            // A. Make HTTP Request
            // In a real app: await http.post('/api/login', model.form());

            // Simulating network delay...
            await new Promise(r => setTimeout(r, 1000));

            // Simulating validation logic
            const { email, password } = model.form();
            if (password !== 'secret') {
                throw new Error("Invalid email or password.");
            }

            // B. Success: Store Token
            const fakeToken = "jwt_token_" + Date.now();

            // Use the framework's cache capability
            cache.set('auth_token', fakeToken);
            cache.set('user_data', { email, name: 'User' });

            console.log("✅ Login Successful. Token stored.");

            // C. Redirect
            // window.location.href = '/dashboard';
            alert("Login Successful! Redirecting...");

        } catch (err) {
            console.error(err);
            model.error.set(err.message || "Login failed.");
        } finally {
            model.isSubmitting.set(false);
        }
    };

    // 3. Render View
    const template = renderView({
        html,
        ...model, // Spread form, error, isSubmitting signals
        update: model.setField,
        submit: attemptLogin
    });

    // 4. Mount
    $(el).empty().append(template);
};
