// resources/assets/js/components/auth/login/model.js

export const createModel = ({ signal, computed }) => {

    // 1. State
    const form = signal({
        email: '',
        password: '',
        remember: false
    });

    const isSubmitting = signal(false);
    const error = signal(null); // Holds login errors (e.g., "Invalid credentials")

    // 2. Validation
    const isValid = computed(() => {
        const { email, password } = form();
        return email.includes('@') && password.length > 0;
    });

    // 3. Actions
    const setField = (key, value) => {
        form.set(prev => ({ ...prev, [key]: value }));
        if (error()) error.set(null); // Clear error on typing
    };

    return { form, isSubmitting, error, isValid, setField };
};
