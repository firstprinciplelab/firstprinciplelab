/**
 * Pages Authentication - RawNode login + register + forgot/reset password submit
 */
'use strict';

document.addEventListener('DOMContentLoaded', function () {
  const form = document.querySelector('#formAuthentication');
  if (!form) return;

  const authMode = String(form.dataset.authMode || '').toLowerCase();
  const action = form.getAttribute('action') || '';

  const isRegister = authMode === 'register' || action === '/auth/register';
  const isLogin = authMode === 'login' || action === '/auth/login';
  const isForgot = authMode === 'forgot' || authMode === 'forgot-password' || action === '/auth/password/forgot';
  const isReset = authMode === 'reset' || authMode === 'reset-password' || action === '/auth/password/reset';

  if (!isRegister && !isLogin && !isForgot && !isReset) return;

  const defaultAlertTarget = isLogin
    ? '#auth-login-alert'
    : isRegister
      ? '#auth-register-alert'
      : isForgot
        ? '#auth-forgot-alert'
        : '#auth-reset-alert';

  const alertTarget = document.querySelector(form.dataset.alertTarget || defaultAlertTarget);
  const submitButton = form.querySelector('[type="submit"]');
  const originalButtonHtml = submitButton ? submitButton.innerHTML : '';

  function escapeHtml(value) {
    return String(value || '').replace(/[<>&"]/g, function (c) {
      return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c];
    });
  }

  function showAlert(type, message, extraHtml) {
    if (!alertTarget) return;
    alertTarget.innerHTML = `<div class="alert alert-${type} mb-4" role="alert">${escapeHtml(message || '')}${extraHtml || ''}</div>`;
  }

  function clearFieldErrors() {
    form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    form.querySelectorAll('[data-rawnode-error]').forEach((el) => el.remove());
  }

  function showFieldErrors(errors) {
    if (!errors || typeof errors !== 'object') return;

    for (const [name, message] of Object.entries(errors)) {
      const input = form.querySelector(`[name="${CSS.escape(name)}"]`) ||
        (name === 'login' ? form.querySelector('[name="email-username"], [name="email_username"], [name="email"], [name="username"]') : null) ||
        (name === 'password_confirmation' ? form.querySelector('[name="password_confirmation"], [name="confirm-password"], [name="passwordConfirmation"]') : null);

      if (!input) continue;

      input.classList.add('is-invalid');

      const holder = document.createElement('div');
      holder.className = 'invalid-feedback d-block';
      holder.dataset.rawnodeError = '1';
      holder.textContent = String(message || 'Invalid value.');

      const parent = input.closest('.form-control-validation') || input.closest('.mb-6') || input.parentNode;
      parent?.appendChild(holder);
    }
  }

  function field(name) { return form.querySelector(`[name="${CSS.escape(name)}"]`); }
  function value(name) { return field(name)?.value?.trim() || ''; }
  function rawValue(name) { return field(name)?.value || ''; }
  function checked(name) { return !!field(name)?.checked; }

  function queryParam(name) {
    try {
      return new URL(window.location.href).searchParams.get(name) || '';
    } catch {
      return '';
    }
  }

  function setHiddenFromQuery(name) {
    const input = field(name);
    if (!input || input.value) return;
    const value = queryParam(name);
    if (value) input.value = value;
  }

  if (isReset) {
    setHiddenFromQuery('token');
    setHiddenFromQuery('email');
  }

  function registerPayload() {
    return {
      first_name: value('first_name'),
      last_name: value('last_name'),
      username: value('username'),
      email: value('email'),
      phone: value('phone'),
      password: rawValue('password'),
      password_confirmation: rawValue('password_confirmation') || rawValue('confirm-password'),
      terms: checked('terms')
    };
  }

  function loginPayload() {
    return {
      login: value('login') || value('email-username') || value('email_username') || value('email') || value('username'),
      password: rawValue('password'),
      remember: checked('remember') || checked('remember-me'),
      redirect: form.dataset.redirectAfterLogin || form.dataset.redirectUrl || ''
    };
  }

  function forgotPayload() {
    return {
      email: value('email') || value('login') || value('email-username')
    };
  }

  function resetPayload() {
    return {
      token: value('token') || queryParam('token'),
      email: value('email') || queryParam('email'),
      password: rawValue('password'),
      password_confirmation: rawValue('password_confirmation') || rawValue('confirm-password') || rawValue('passwordConfirmation')
    };
  }

  function setLoading(loading, text) {
    if (!submitButton) return;
    submitButton.disabled = !!loading;
    submitButton.innerHTML = loading ? text : originalButtonHtml;
  }

  async function postJson(url, payload) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest'
      },
      credentials: 'same-origin',
      body: JSON.stringify(payload)
    });

    const result = await response.json().catch(() => ({}));
    return { response, result };
  }

  async function submitRegister(event) {
    event.preventDefault();
    clearFieldErrors();
    showAlert('info', 'Creating your account and sending verification email...');
    setLoading(true, 'Creating account...');

    try {
      const { response, result } = await postJson(form.dataset.registerUrl || action || '/auth/register', registerPayload());

      if (!response.ok || !result.ok) {
        console.error('[RawNode Register] failed:', result);
        showAlert('danger', result.message || result.mailReason || 'Registration failed.');
        showFieldErrors(result.errors);
        return;
      }

      console.log('[RawNode Register] success:', result);
      showAlert('success', result.message || 'Account created. Check your email.');

      if (result.devVerificationUrl) console.log('[RawNode Register] dev verification URL:', result.devVerificationUrl);

      window.setTimeout(() => {
        window.location.href = result.redirect || form.dataset.redirectUrl || '/auth-verify-email-cover';
      }, 800);
    } catch (err) {
      console.error('[RawNode Register] request error:', err);
      showAlert('danger', err.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  async function submitLogin(event) {
    event.preventDefault();
    clearFieldErrors();
    showAlert('info', 'Signing you in...');
    setLoading(true, 'Signing in...');

    try {
      const { response, result } = await postJson(form.dataset.loginUrl || action || '/auth/login', loginPayload());

      if (!response.ok || !result.ok) {
        console.error('[RawNode Login] failed:', result);

        if (result.code === 'EMAIL_NOT_VERIFIED') {
          const href = result.redirect || '/auth-verify-email-cover';
          showAlert('warning', result.message || 'Please verify your email address before signing in.', ` <a class="alert-link" href="${escapeHtml(href)}">Open verification page</a>`);
        } else {
          showAlert('danger', result.message || 'Login failed.');
        }

        showFieldErrors(result.errors);
        return;
      }

      console.log('[RawNode Login] success:', result);
      showAlert('success', result.message || 'Signed in successfully.');

      window.setTimeout(() => {
        window.location.href = result.redirect || form.dataset.redirectUrl || '/app-ecommerce-dashboard';
      }, 300);
    } catch (err) {
      console.error('[RawNode Login] request error:', err);
      showAlert('danger', err.message || 'Login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function submitForgot(event) {
    event.preventDefault();
    clearFieldErrors();
    showAlert('info', 'Sending password reset link...');
    setLoading(true, 'Sending...');

    try {
      const { response, result } = await postJson(form.dataset.forgotUrl || action || '/auth/password/forgot', forgotPayload());

      if (!response.ok || !result.ok) {
        console.error('[RawNode Forgot Password] failed:', result);
        showAlert('danger', result.message || result.mailReason || 'Could not send password reset link.');
        showFieldErrors(result.errors);

        if (result.devResetUrl) {
          console.log('[RawNode Forgot Password] dev reset URL:', result.devResetUrl);
        }
        return;
      }

      console.log('[RawNode Forgot Password] success:', result);

      const devLink = result.devResetUrl
        ? ` <a class="alert-link" href="${escapeHtml(result.devResetUrl)}">Open dev reset link</a>`
        : '';

      if (result.devResetUrl) console.log('[RawNode Forgot Password] dev reset URL:', result.devResetUrl);

      showAlert('success', result.message || 'If an account exists for that email, a password reset link has been sent.', devLink);
    } catch (err) {
      console.error('[RawNode Forgot Password] request error:', err);
      showAlert('danger', err.message || 'Could not send password reset link.');
    } finally {
      setLoading(false);
    }
  }

  async function submitReset(event) {
    event.preventDefault();
    clearFieldErrors();
    showAlert('info', 'Resetting your password...');
    setLoading(true, 'Resetting...');

    try {
      const { response, result } = await postJson(form.dataset.resetUrl || action || '/auth/password/reset', resetPayload());

      if (!response.ok || !result.ok) {
        console.error('[RawNode Reset Password] failed:', result);
        showAlert('danger', result.message || 'Could not reset password.');
        showFieldErrors(result.errors);
        return;
      }

      console.log('[RawNode Reset Password] success:', result);
      showAlert('success', result.message || 'Password reset. You can now sign in.');

      window.setTimeout(() => {
        window.location.href = result.redirect || form.dataset.redirectUrl || '/auth-login-cover?reset=1';
      }, 700);
    } catch (err) {
      console.error('[RawNode Reset Password] request error:', err);
      showAlert('danger', err.message || 'Could not reset password.');
    } finally {
      setLoading(false);
    }
  }

  const handler = isLogin
    ? submitLogin
    : isRegister
      ? submitRegister
      : isForgot
        ? submitForgot
        : submitReset;

  form.addEventListener('submit', handler);
});