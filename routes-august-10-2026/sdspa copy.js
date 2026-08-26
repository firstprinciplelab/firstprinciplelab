'use strict';

// routes/web.js

import { Router } from '#Router';

Router.get('/apps', (req, res) => {
  res.render('index');
})
Router.get('/logistics', (req, res) => {
  res.render('logistics');
})

Router.get('/academy', (req, res) => {
  res.render('academy');
})

Router.get('/ecommerce', (req, res) => {
  res.render('ecommerce');
})

Router.get('/customer', (req, res) => {
  res.render('customer');
})

  

export default Router

