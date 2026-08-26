'use strict';
import DocumentationIndexPage from '#app/Sdspa/Pages/DocumentationIndexPage.js';
import DocumentationPage from '#app/Sdspa/Pages/DocumentationPage.js';
import DocumentationSearchPage from '#app/Sdspa/Pages/DocumentationSearchPage.js';
export default function documentationSdspaRoutes(router) {
  router.get('/docs', DocumentationIndexPage, { sdspa: true, name: 'documentation.index' });
  router.get('/docs/search', DocumentationSearchPage, { sdspa: true, name: 'documentation.search' });
  router.get('/docs/:slug', DocumentationPage, { sdspa: true, name: 'documentation.show' });
}
