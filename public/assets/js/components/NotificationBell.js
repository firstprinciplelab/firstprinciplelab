import { notificationStore, clearNotifications } from '../stores/notifications.js';

export function NotificationBell(el) {
    const badge = el.querySelector('.badge');
    const messageBox = el.querySelector('.dropdown-msg');

    // Subscribe to the store
    notificationStore.subscribe((state) => {
        // 1. Update Badge Count
        badge.textContent = state.unreadCount;

        // 2. Show/Hide Badge (Red Dot)
        badge.style.display = state.unreadCount > 0 ? 'inline-block' : 'none';

        // 3. Animation: Pulse if new message arrived
        if (state.unreadCount > 0) {
            el.classList.add('pulse-animation');
            setTimeout(() => el.classList.remove('pulse-animation'), 1000);
        }

        // 4. Update Dropdown Text
        if (state.latest && messageBox) {
            messageBox.textContent = state.latest;
        }
    });

    // Clear on click
    el.addEventListener('click', () => {
        clearNotifications();
    });
}
