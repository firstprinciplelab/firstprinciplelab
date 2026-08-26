import { createModel } from './model.js';
import renderView from './view.js';
import styles from './styles.js'; // 1. Import Styles Here

export default ({ el, $, html, signal, computed, effect, createPersistedStore }) => {

    // --- 1. INITIALIZE MODEL ---
    const model = createModel({ createPersistedStore, signal, computed, effect });

    // --- 2. CONTROLLER LOGIC ---
    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!model.isValid()) return;

        model.isSubmitting.set(true);

        try {
            await new Promise(r => setTimeout(r, 1500));
            console.log("🚀 Payload:", model.getRaw());
            alert(`Welcome, ${model.form().name}!`);
            model.reset();
        } catch (error) {
            console.error(error);
        } finally {
            model.isSubmitting.set(false);
        }
    };

    // --- 3. RENDER VIEW ---
    const template = renderView({
        html,
        form: model.form,
        isValid: model.isValid,
        isSubmitting: model.isSubmitting,
        update: model.update,
        submit: handleSubmit
    });

    // --- 4. MOUNT ---
    // A. Inject HTML
    $(el).empty().append(template);

    // B. Inject Styles (Safely)
    // We create a style tag manually to avoid HTML escaping
    const styleTag = document.createElement('style');
    styleTag.textContent = styles; // .textContent does not escape CSS characters
    el.appendChild(styleTag);
};
