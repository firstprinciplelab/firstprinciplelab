// resources/assets/js/customizer.js

(function () {
  const parents = document.querySelectorAll('.one-page-nav li.has-submenu');

  parents.forEach((li) => {
    // Auto-open if any child is active
    if (li.querySelector('ul > li.is-active')) li.classList.add('is-open');

    const a = li.querySelector(':scope > a');
    if (!a) return;

    a.addEventListener('click', (e) => {
      const rect = a.getBoundingClientRect();
      const toggleZoneLeft = rect.right - 44; // px

      // Ignore keyboard events (clientX undefined)
      if (typeof e.clientX !== 'number') return;

      // Only toggle when clicking near the right edge (chevron area)
      if (e.clientX >= toggleZoneLeft) {
        e.preventDefault();
        li.classList.toggle('is-open');
      }
    });
  });
})();