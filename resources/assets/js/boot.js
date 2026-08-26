import { $ } from '@domx';
import { DomCounter } from '@components/DomCounter.js';

export function bootApp() {
    console.log('🔄 Booting App (Brute Force Mode)...');

    // 1. BOOT COMPONENTS
    const $counter = $('#my-local-counter');
    if ($counter.length) DomCounter($counter);
    if (window.Live) window.Live.scan();

    // 2. FORCE VISUALS (Wait 50ms for DOM Paint)
    setTimeout(() => {

        // --- A. FORCE ANIMATIONS TO SHOW ---
        // The theme sets opacity: 0 on these elements. We force them visible.
        // We do this manually so we don't rely on scrollCue.js
        const hiddenElements = document.querySelectorAll('[data-cues], [data-cue], .d-none-hero');
        hiddenElements.forEach(el => {
            el.style.opacity = '1';
            el.style.visibility = 'visible';
            el.style.animation = 'none';
            el.classList.add('show'); // Common bootstrap/theme helper
        });
        console.log(`   👁️ Forced visibility on ${hiddenElements.length} elements`);

        // --- B. MANUALLY APPLY BACKGROUND IMAGES ---
        // We replicate the theme's logic here so it works even if window.theme fails
        const bgImages = document.querySelectorAll("[data-image-src]");
        bgImages.forEach(el => {
            const src = el.getAttribute('data-image-src');
            if (src) {
                el.style.backgroundImage = `url('${src}')`;
                // Force mobile class if needed (simple check)
                if (window.innerWidth < 992) el.classList.add("mobile");
            }
        });
        console.log(`   🖼️ Applied backgrounds to ${bgImages.length} elements`);

        // --- C. ATTEMPT THEME RE-INIT (For Sliders/Interactive stuff) ---
        if (window.theme) {
            try {
                // Re-init Swipers (Essential for News/Rooms)
                if (typeof window.theme.swiperSlider === 'function') {
                    window.theme.swiperSlider();
                }

                // Re-init Lightboxes
                if (typeof window.theme.gLightbox === 'function') {
                    window.theme.gLightbox();
                }

                // Attempt to update ScrollCue (Animations) cleanly
                if (window.scrollCue) {
                    window.scrollCue.update();
                }
            } catch (err) {
                console.warn('   ⚠️ Theme partial re-init failed:', err);
            }
        } else {
            console.error('   ❌ window.theme is NOT defined. Check header script loading.');
        }

    }, 100); // Increased to 100ms to be safe
}

// Listen for the SPA Event
$(document).on('raw:page-loaded', () => {
    bootApp();
});
