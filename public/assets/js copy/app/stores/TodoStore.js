import { createCache } from "../../src/libs/create-cache.js";

// Create a dedicated cache for Todos
// This automatically handles persistence to localStorage key 'rnr-cache:todos'
const todoCache = createCache({
    persist: true,
    persistKey: 'todos',
    ttl: 0
});

// Initialize default state if empty
if (todoCache.get('items') === undefined) {
    todoCache.set('items', []);
}

export const todoStore = {
    // Expose the raw signal for the view to bind to
    items: todoCache.select('items'),

    // --- Actions ---
    
    add(text) {
        if (!text.trim()) return;
        const current = todoCache.get('items') || [];
        todoCache.set('items', [...current, { 
            id: Date.now(), 
            title: text, 
            completed: false 
        }]);
    },

    remove(id) {
        const current = todoCache.get('items') || [];
        todoCache.set('items', current.filter(t => t.id !== id));
    },

    toggle(id) {
        const current = todoCache.get('items') || [];
        todoCache.set('items', current.map(t => 
            t.id === id ? { ...t, completed: !t.completed } : t
        ));
    },

    clearCompleted() {
        const current = todoCache.get('items') || [];
        todoCache.set('items', current.filter(t => !t.completed));
    }
};