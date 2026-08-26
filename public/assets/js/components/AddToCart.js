import { cartStore } from '../stores/cart.js'; // Import the SAME shared brain

export function AddToCart(el) {
    // When clicked, update the shared store
    el.addEventListener('click', (e) => {
        e.preventDefault();

        // Add 1 to the cart
        cartStore.update(n => n + 1);

        // Visual feedback on the button itself
        const originalText = el.textContent;
        el.textContent = "✅ Added!";
        setTimeout(() => el.textContent = originalText, 1000);
    });
}
