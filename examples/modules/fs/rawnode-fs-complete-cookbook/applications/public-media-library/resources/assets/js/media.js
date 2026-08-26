'use strict';
document.addEventListener('click', (event) => { const button = event.target.closest('[data-media-delete]'); if (button) button.dispatchEvent(new CustomEvent('media:delete-requested', { bubbles: true, detail: { path: button.dataset.mediaDelete } })); });
