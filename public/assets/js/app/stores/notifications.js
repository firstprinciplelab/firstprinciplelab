import { createPersistedStore } from '@libs/raw-fetch.mjs';

// 1. Create a Store for unread notifications
// We persist it so if they refresh, the red dot stays there.
export const notificationStore = createPersistedStore('user_notifications', {
    unreadCount: 0,
    latest: null
});

// 2. Helper to add a notification
export const addNotification = (message) => {
    notificationStore.update(state => ({
        unreadCount: state.unreadCount + 1,
        latest: message
    }));
};

// 3. Helper to clear
export const clearNotifications = () => {
    notificationStore.update(state => ({ ...state, unreadCount: 0 }));
};
