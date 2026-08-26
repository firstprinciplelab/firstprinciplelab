// ✅ Import from your powerful utility file
import { createPersistedStore } from '#raw-fetch.js';

export function Counter(el) {
    // 1. GET SETTINGS
    // We use a unique key for storage. Default to 'counter_global' if none provided.
    const key = el.getAttribute('data-key') || 'counter_global';

    // 2. INIT STORE
    // Your createPersistedStore automatically checks localStorage!
    // If found, it uses the saved value. If not, it starts at 0.
    const store = createPersistedStore(key, 0);

    // 3. SELECT ELEMENTS
    const display = el.querySelector('[data-display]');
    const btnInc = el.querySelector('[data-inc]');
    const btnDec = el.querySelector('[data-dec]');
    const btnReset = el.querySelector('[data-reset]');

    // 4. SUBSCRIBE (The Reactivity)
    // The store automatically saves to localStorage whenever this updates.
    store.subscribe((val) => {
        // Update the UI
        if (display) display.textContent = val;

        // Optional: Disable minus button if 0
        if (btnDec) btnDec.disabled = (val <= 0);
    });

    // 5. BIND EVENTS
    // We use .update(fn) because your store supports it
    if (btnInc) {
        btnInc.onclick = () => store.update(n => n + 1);
    }

    if (btnDec) {
        btnDec.onclick = () => store.update(n => n - 1);
    }

    if (btnReset) {
        btnReset.onclick = () => {
            if(confirm('Reset this counter?')) store.set(0);
        };
    }
}
