'use strict';

// resources/assets/js/app/views/home.js
export default function renderHome(context = {}) {
  const documentRef = context.document || globalThis.document;
  const section = documentRef.createElement('section');
  section.className = 'rn-frontend-view';
  const heading = documentRef.createElement('h1');
  heading.textContent = context.title || 'Home';
  section.append(heading);
  return section;
}
