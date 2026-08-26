import { cartStore } from '../stores/cart.js'; // Import the shared brain

export function CartWidget(el) {
    const display = el.querySelector('span');

    // Subscribe to the shared store
    cartStore.subscribe((count) => {
        display.textContent = `Cart (${count})`;

        // Optional: Add a visual "bump" animation when it changes
        if (count > 0) {
            el.style.transform = "scale(1.2)";
            setTimeout(() => el.style.transform = "scale(1)", 200);
        }
    });
}
