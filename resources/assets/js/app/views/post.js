'use strict';

// resources/assets/js/app/views/post.js
export default function renderPost(context = {}) {
  const documentRef = context.document || globalThis.document;
  const section = documentRef.createElement('section');
  section.className = 'rn-frontend-view';
  const heading = documentRef.createElement('h1');
  heading.textContent = context.title || 'Post';
  section.append(heading);
  return section;
}
