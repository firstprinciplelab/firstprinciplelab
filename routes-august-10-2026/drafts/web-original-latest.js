'use strict';

// routes/web.js


import { Router } from "#Router";

import HomeController from "#controllers/HomeController.js";

import Counter from "#Live/Counter.js";



Router.get('/', [HomeController, 'index'])
  .name('home');

Router.get('/me', (req, res) => {
  return res.docs('labo')
})

Router.live("/counter", Counter);

Router.get('/favicon.ico', (req, res) =>
  res.status(204).send(),
);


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