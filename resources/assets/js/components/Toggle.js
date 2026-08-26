// ✅ Import the built-in Signal from your system



	console.log("⚡ RawPress Reactive Main Layout Loaded. Heello!");
export function Toggle(el) {

    let isOpen = false;
    const trigger = el.querySelector('[data-trigger]');
    const content = el.querySelector('[data-content]');

    if (!trigger || !content) return;

    const update = () => {
        content.style.display = isOpen ? 'block' : 'none';
    };

    trigger.addEventListener('click', (e) => {
        e.preventDefault();
        isOpen = !isOpen;
        update();
    });

    update(); // Init

	console.log("⚡ [RawClient] Toggle component mounted........");
}
