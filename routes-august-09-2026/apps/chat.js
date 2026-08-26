"use strict";

import { Router } from "#Router";



// Access middleware aliases are installed by src/foundation/providers/AccessServiceProvider.js.
// `staff` is the employee/cashier/server role in the current User model.
const CUSTOMER_AREA = 'role:customer|admin|super-admin';
const EMPLOYEE_AREA = 'role:staff|admin|super-admin';
const ADMIN_AREA = 'role:admin|super-admin';
const SUPER_ADMIN_AREA = 'role:super-admin';

Router.get('/app-chat', (req, res) => {
    return res.render('app-chat');
}).middleware('auth', EMPLOYEE_AREA)
  .name('app.chat');

export default Router;
