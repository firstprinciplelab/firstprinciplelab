export const createModel = ({ signal, cache }) => {

    // 1. State Signals
    const user = signal(null);
    const systemStatus = signal('Connecting...'); // Default state
    const notifications = signal(0);

    // 2. Actions
    const setUser = (data) => user.set(data);

    const setStatus = (status) => systemStatus.set(status);

    const logout = () => {
        // Clear all auth data
        cache.del('auth_token');
        cache.del('user_data');

        // Hard reload to clear memory and reset app
        window.location.href = '/login';
    };

    return {
        user,
        systemStatus,
        notifications,
        setUser,
        setStatus,
        logout
    };
};
