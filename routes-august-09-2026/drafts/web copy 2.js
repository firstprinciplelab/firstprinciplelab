'use strict';

// routes/web.js

import { Router } from '#Router';

import HomeController from '#controllers/HomeController.js';
import DocsHomeController from '#controllers/Docs/HomeController.js';
import RawMongoController from '#controllers/Docs/RawMongo/RawMongoController.js';



// import MarkdownCounter from '#Live/MarkdownCounter.js';
import WorkshopCounter from "#Live/WorkshopCounter.js";
import WorkshopTodos from "#Live/WorkshopTodos.js";
import WorkshopContactForm from "#Live/WorkshopContactForm.js";
import WorkshopDashboard from "#Live/WorkshopDashboard.js";
import Register from '../app/Live/Auth/Register.js';




const CUSTOMER_AREA = 'role:customer|admin|super-admin';
const EMPLOYEE_AREA = 'role:staff|admin|super-admin';
const ADMIN_AREA = 'role:admin|super-admin';
const SUPER_ADMIN_AREA = 'role:super-admin';



/* -------------------------------------------------------------------------- */
/* Live workshop                                                            */
/* -------------------------------------------------------------------------- */


// Router.live('/workshop/markdown-counter', MarkdownCounter, {
//     name: 'workshop.markdown-counter',
//     page: true,
//     sdspa: true,
//     title: 'Workshop Markdown Counter',
//     props: { count: 0, step: 1 },
// });

import './live-markdown-examples.js';
Router.live("/workshop", WorkshopDashboard, {
    name: "workshop.index",
    page: true,
    sdspa: true,
    title: "RawNode Live Workshop",
    room: "public.workshop.dashboard",
});
Router.live("/workshop/counter", WorkshopCounter, {
    name: "workshop.counter",
    page: true,
    sdspa: true,
    title: "Workshop Counter",
    props: { count: 0, step: 1 },
});
Router.live("/workshop/todos", WorkshopTodos, {
    name: "workshop.todos",
    page: true,
    sdspa: true,
    title: "Workshop Todos",
});
Router.live("/workshop/contact", WorkshopContactForm, {
    name: "workshop.contact",
    page: true,
    sdspa: true,
    title: "Workshop Contact",
});
Router.live("/workshop/register", Register, {
    name: "workshop.register",
    page: true,
    sdspa: true,
    title: "Live Registration",
    props: { loginUrl: "/login" },
});






import CounterVNext from '#Live/CounterVNext.js';

Router.live('/examples/live-vnext-counter', CounterVNext, {
  name: 'examples.live-vnext-counter',
  page: true,
  sdspa: true,

  room: 'public.examples.counter',
  props: { count: 0, step: 1 },
});




Router.get('/', [HomeController, 'index'])
  .name('home');

registerChatRoutes(Router);



Router.get('/docs/1.x', [DocsHomeController, 'index'])
  .name('docs.index');


/* -------------------------------------------------------------------------- */
/* RawMongo root context                                                      */
/* -------------------------------------------------------------------------- */

Router.get('/docs/1.x/rawmongo', [RawMongoController, 'index'])
  .name('docs.rawmongo.index');

// Root RawMongo guide pages. These Markdown files live directly under:
// resources/views/docs/rawmongo/*.md
Router.get(
  '/docs/1.x/rawmongo/main-features',
  [RawMongoController, 'mainFeatures'],
)
  .name('docs.rawmongo.mainFeatures');

Router.get(
  '/docs/1.x/rawmongo/quick-start',
  [RawMongoController, 'quickStart'],
)
  .name('docs.rawmongo.quickStart');

Router.get(
  '/docs/1.x/rawmongo/architecture',
  [RawMongoController, 'architecture'],
)
  .name('docs.rawmongo.architecture');

Router.get(
  '/docs/1.x/rawmongo/configuration',
  [RawMongoController, 'configuration'],
)
  .name('docs.rawmongo.configuration');

/* -------------------------------------------------------------------------- */
/* RawMongo dedicated submodule contexts                                      */
/* -------------------------------------------------------------------------- */

// Register every dedicated Admin route before the generic :module route.
registerRawMongoAdminDocsRoutes(Router, {
  version: '1.x',
  basePath: '/docs/1.x/rawmongo/admin',
  includeLanding: true,
  expectedCount: 23,
});

// Other future dedicated submodule registrars belong here, for example:
// registerRawMongoModelDocsRoutes(...)
// registerRawMongoGridFsDocsRoutes(...)

/* -------------------------------------------------------------------------- */
/* RawMongo generic primitive landing                                         */
/* -------------------------------------------------------------------------- */

// This route is only for actual primitive submodule landing pages, such as
// /rawmongo/model or /rawmongo/gridfs. Keep it after every static/root/deep
// RawMongo route.
Router.get(
  '/docs/1.x/rawmongo/:module',
  [RawMongoController, 'submodule'],
)
  .name('docs.rawmongo.submodule');


/* -------------------------------------------------------------------------- */
/* LEARN                                                                  */
/* -------------------------------------------------------------------------- */





/* -------------------------------------------------------------------------- */
/* Apps and Pages routes                                                          */
/* -------------------------------------------------------------------------- */

 import './apps/index.js';

/* -------------------------------------------------------------------------- */
/* Public/auth routes                                                          */
/* -------------------------------------------------------------------------- */
import './auth/index.js';

/* -------------------------------------------------------------------------- */
/* Employee/staff POS area                                                     */
/* -------------------------------------------------------------------------- */

import './pos/index.js';

/* -------------------------------------------------------------------------- */
/* Admin area                                                                  */
/* -------------------------------------------------------------------------- */


/* -------------------------------------------------------------------------- */
/* Live                                                                  */
/* -------------------------------------------------------------------------- */

import './live/index.js';



Router.get('/admin/search', [GlobalSearchController, 'search'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.search');



import './sdspa.js';

Router.get('/favicon.ico', (req, res) =>
  res.status(204).send(),
);


// Router.get('*', (req, res, next) => {
//   const accept = req.headers.accept || '';
//   if (!accept.includes('text/html')) return next();
//   return res.docs('layouts.app');
// });

Router.get('*', (req, res, next) => {
  const accept = String(req?.headers?.accept || '');

  if (!accept.includes('text/html')) {
    return next();
  }

  return res.status(404).render('errors.404', {
    title: 'Page Not Found',
    message: 'The requested documentation page could not be found.',
    docsVersion: '1.x',
    docsBase: '/docs/1.x',
    docsBasePath: '/docs/1.x',
    backUrl: '/docs/1.x',
    backLabel: 'Back to Documentation',
  });
});



export default Router;