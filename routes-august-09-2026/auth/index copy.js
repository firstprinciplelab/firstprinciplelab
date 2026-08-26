"use strict";

import { Router } from "#Router";

import AuthRegisterController from '#controllers/Auth/RegisterController.js';
import AuthLoginController from '#controllers/Auth/LoginController.js';
import PasswordResetController from '#controllers/Auth/PasswordResetController.js';


// Access middleware aliases are installed by src/foundation/providers/AccessServiceProvider.js.
// `staff` is the employee/cashier/server role in the current User model.
const CUSTOMER_AREA = 'role:customer|admin|super-admin';
const EMPLOYEE_AREA = 'role:staff|admin|super-admin';
const ADMIN_AREA = 'role:admin|super-admin';
const SUPER_ADMIN_AREA = 'role:super-admin';

Router.get('/auth-login-cover', [AuthLoginController, 'create']).middleware('throttle.auth').name('auth.login');
Router.get('/login', [AuthLoginController, 'create']).middleware('throttle.auth').name('auth.login');
//Router.post('/auth/login', [AuthLoginController, 'store']).name('auth.login.store');
Router.post('/auth/login', [AuthLoginController, 'store'])
  .middleware('throttle.auth')
  .name('auth.login.store');
Router.post('/auth/logout', [AuthLoginController, 'logout']).name('auth.logout');
Router.get('/auth/logout', [AuthLoginController, 'logout']).name('auth.logout');

Router.get('/auth-register-cover', [AuthRegisterController, 'create']).name('auth.register');
Router.post('/auth/register', [AuthRegisterController, 'store']).name('auth.register.store');
Router.get('/auth/email/verify', [AuthRegisterController, 'verifyEmail']).name('auth.email.verify');
Router.post('/auth/email/verification-notification', [AuthRegisterController, 'resendVerification']).name('auth.email.resend');


Router.get('/auth-forgot-password-cover', [PasswordResetController, 'create']).name('auth.password.request');
// Router.post('/auth/password/forgot', [PasswordResetController, 'sendResetLink']).name('auth.password.email');
Router.post('/auth/password/forgot', [PasswordResetController, 'sendResetLink'])
  .middleware('throttle.auth')
  .name('auth.password.email');
Router.get('/auth-reset-password-cover', [PasswordResetController, 'edit']).name('auth.password.reset');
//Router.post('/auth/password/reset', [PasswordResetController, 'reset']).name('auth.password.update');

Router.post('/auth/password/reset', [PasswordResetController, 'reset'])
  .middleware('throttle.auth')
  .name('auth.password.update');

Router.get('/auth-verify-email-cover', (req, res) => {
    res.render('auth-verify-email-cover')
});

  export default Router;
