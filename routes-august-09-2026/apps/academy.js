"use strict";

import { Router } from "#Router";



// Access middleware aliases are installed by src/foundation/providers/AccessServiceProvider.js.
// `staff` is the employee/cashier/server role in the current User model.
const CUSTOMER_AREA = 'role:customer|admin|super-admin';
const EMPLOYEE_AREA = 'role:staff|admin|super-admin';
const ADMIN_AREA = 'role:admin|super-admin';
const SUPER_ADMIN_AREA = 'role:super-admin';

Router.get('/app-academy-dashboard', (req, res) => {
    return res.render('app-academy-dashboard');
}).middleware('auth', EMPLOYEE_AREA)
  .name('app.academy.dashboard');


  Router.get('/app-academy-course', (req, res) => {
    return res.render('app-academy-course');
}).middleware('auth', EMPLOYEE_AREA)
  .name('app.academy.course');

    Router.get('/app-academy-course-details', (req, res) => {
    return res.render('app-academy-course-details');
}).middleware('auth', EMPLOYEE_AREA)
  .name('app.academy.course.details');


export default Router;
