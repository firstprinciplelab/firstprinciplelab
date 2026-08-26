import { createPersistedStore } from '#raw-fetch';

// We create the store here. This runs only ONCE.
// 'cart_count' is the key used in localStorage.
export const cartStore = createPersistedStore('cart_count', 0);
