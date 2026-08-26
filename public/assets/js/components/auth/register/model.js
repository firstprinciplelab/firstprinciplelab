/**
 * The Model
 * Responsibilities: State initialization, Persistence, Validation, Data updates.
 */
export const createModel = ({ createPersistedStore, signal, computed, effect }) => {

    // 1. Persistent Data Source
    const store = createPersistedStore('reg_draft', {
        name: '',
        email: '',
        password: ''
    });

    // 2. Reactive Signals
    const form = signal(store.get());
    const isSubmitting = signal(false);

    // 3. Side Effects (Persistence Sync)
    effect(() => store.set(form()));

    // 4. Computed Logic (Validation)
    const isValid = computed(() => {
        const { name, email, password } = form();
        return name.length > 2 && email.includes('@') && password.length >= 6;
    });

    // 5. Actions (State Mutators)
    const update = (field, value) => {
        form.set(prev => ({ ...prev, [field]: value }));
    };

    const reset = () => {
        form.set({ name: '', email: '', password: '' });
    };

    // Return the Public API for this Model
    return {
        form,
        isSubmitting,
        isValid,
        update,
        reset,
        // Expose store getter if controller needs raw access
        getRaw: () => store.get()
    };
};
