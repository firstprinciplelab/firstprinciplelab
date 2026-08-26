'use strict';
import { LIVE_DOCS_PAGES } from './catalog.js';
import { LIVE_BOOK_SIDEBARS } from './sidebars.js';
import { liveDocsLayout } from '../../../config/docs/menus/live/layouts.js';

function normalizeBase(value) { return `/${String(value || '/docs/1.x/live').replace(/^\/+|\/+$/g,'')}`; }
function pagePath(page, basePath) { return page.path ? `${basePath}/${page.path}` : basePath; }

/**
 * Register official Live documentation routes against a real router instance.
 * Importing this module never registers routes and never touches the Router facade.
 */
export function registerLiveOfficialDocumentation(router, options = {}) {
  if (!router || typeof router.docsSpa !== 'function') throw new TypeError('A router instance exposing docsSpa() is required.');
  const basePath = normalizeBase(options.basePath || '/docs/1.x/live');
  const registered = [];
  for (const page of LIVE_DOCS_PAGES) {
    const layout = liveDocsLayout(page.book);
    const route = router.docsSpa(pagePath(page, basePath), page.view, {
      ...layout,
      title: page.title,
      props: {
        docsSection: `live-${page.book}`,
        docsContext: `live-${page.book}`,
        docsPageId: page.id,
        docsPage: page,
        docsCurrentPath: pagePath(page, basePath),
        docsNavTree: LIVE_BOOK_SIDEBARS[page.book],
      },
    });
    route?.name?.(`docs.live.${page.routeName}`);
    registered.push(Object.freeze({ id:page.id, path:pagePath(page,basePath), name:`docs.live.${page.routeName}` }));
  }
  return Object.freeze(registered);
}
export default registerLiveOfficialDocumentation;
