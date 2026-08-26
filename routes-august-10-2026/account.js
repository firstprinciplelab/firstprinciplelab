'use strict';

// routes/account.js

import { Router } from '#Router';

Router.get('/pages-account-settings-account', (req, res) => {
    res.render('pages-account-settings-account');
}).middleware('session').name('account.settings.account');

Router.get('/pages-account-settings-security', (req, res) => {
    res.render('pages-account-settings-security');
}).middleware('session').name('account.settings.security');

Router.get('/pages-account-settings-billing', (req, res) => {
    res.render('pages-account-settings-billing');
}).middleware('session').name('account.settings.billing');

Router.get('/pages-account-settings-notifications', (req, res) => {
    res.render('pages-account-settings-notifications');
}).middleware('session').name('account.settings.notifications');

Router.get('/pages-account-settings-connections', (req, res) => {
    res.render('pages-account-settings-connections');
}).middleware('session').name('account.settings.connections');

export default Router;