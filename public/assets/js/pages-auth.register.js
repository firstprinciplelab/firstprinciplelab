/**
 * Pages Authentication
 */
'use strict';

document.addEventListener('DOMContentLoaded', function () {
  (() => {
    const formAuthentication = document.querySelector('#formAuthentication');

    function formMode(form) {
      return String(form?.dataset?.authMode || '').toLowerCase();
    }

    function isRegisterForm(form) {
      return formMode(form) === 'register' || form?.matches?.('[data-register-url]');
    }

    function fieldValue(form, name) {
      const field = form.querySelector(`[name="${CSS.escape(name)}"]`);
      if (!field) return '';
      if (field.type === 'checkbox') return field.checked;
      return field.value;
    }

    function showAlert(form, type, message, details) {
      const target = document.querySelector(form.dataset.alertTarget || '#auth-register-alert');
      if (!target) return;

      const detailHtml = details && typeof details === 'object'
        ? `<ul class="mb-0 mt-2">${Object.values(details).map(v => `<li>${String(v)}</li>`).join('')}</ul>`
        : '';

      target.innerHTML = `
        <div class="alert alert-${type} alert-dismissible" role="alert">
          <div>${message || ''}</div>
          ${detailHtml}
          <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
        </div>`;
    }

    function setSubmitting(form, submitting) {
      const buttons = form.querySelectorAll('button[type="submit"], button[data-submit]');
      buttons.forEach(button => {
        button.disabled = submitting;
        if (!button.dataset.originalText) button.dataset.originalText = button.innerHTML;
        button.innerHTML = submitting ? 'Creating account...' : button.dataset.originalText;
      });
    }

    function registerPayload(form) {
      return {
        first_name: fieldValue(form, 'first_name'),
        last_name: fieldValue(form, 'last_name'),
        username: fieldValue(form, 'username'),
        email: fieldValue(form, 'email'),
        phone: fieldValue(form, 'phone'),
        password: fieldValue(form, 'password'),
        password_confirmation: fieldValue(form, 'password_confirmation') || fieldValue(form, 'confirm-password'),
        terms: !!fieldValue(form, 'terms'),
      };
    }

    async function submitRegister(form) {
      if (form.dataset.submitting === '1') return;
      form.dataset.submitting = '1';
      setSubmitting(form, true);
      showAlert(form, 'info', 'Creating your account...');

      try {
        const response = await fetch(form.dataset.registerUrl || form.action || '/auth/register', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify(registerPayload(form)),
        });

        const payload = await response.json().catch(() => ({}));

        if (!response.ok || payload.ok === false) {
          showAlert(form, 'danger', payload.message || 'Registration failed.', payload.errors);
          return;
        }

        showAlert(form, 'success', payload.message || 'Account created. Please check your email.');

        if (payload.devVerificationUrl) {
          console.info('[RawNode Auth] Dev verification URL:', payload.devVerificationUrl);
        }

        const redirect = payload.redirect || form.dataset.redirectUrl;
        if (redirect) window.location.assign(redirect);
      } catch (error) {
        showAlert(form, 'danger', error?.message || 'Registration failed.');
      } finally {
        form.dataset.submitting = '0';
        setSubmitting(form, false);
      }
    }

    function validatorsFor(form) {
      const fields = {};

      if (form.querySelector('[name="first_name"]')) {
        fields.first_name = {
          validators: {
            notEmpty: { message: 'Please enter your first name' },
            stringLength: { min: 2, message: 'First name must be at least 2 characters' },
          },
        };
      }

      if (form.querySelector('[name="last_name"]')) {
        fields.last_name = {
          validators: {
            notEmpty: { message: 'Please enter your last name' },
            stringLength: { min: 2, message: 'Last name must be at least 2 characters' },
          },
        };
      }

      if (form.querySelector('[name="phone"]')) {
        fields.phone = {
          validators: {
            regexp: {
              regexp: /^[+0-9().\-\s]{7,32}$/,
              message: 'Please enter a valid phone number',
            },
          },
        };
      }

      if (form.querySelector('[name="username"]')) {
        fields.username = {
          validators: {
            notEmpty: { message: 'Please enter username' },
            stringLength: { min: 3, message: 'Username must be at least 3 characters' },
            regexp: {
              regexp: /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/,
              message: 'Username can contain letters, numbers, underscore, dot, and dash',
            },
          },
        };
      }

      if (form.querySelector('[name="email"]')) {
        fields.email = {
          validators: {
            notEmpty: { message: 'Please enter your email' },
            emailAddress: { message: 'Please enter a valid email address' },
          },
        };
      }

      if (form.querySelector('[name="email-username"]')) {
        fields['email-username'] = {
          validators: {
            notEmpty: { message: 'Please enter email / username' },
            stringLength: { min: 3, message: 'Email / username must be at least 3 characters' },
          },
        };
      }

      if (form.querySelector('[name="password"]')) {
        fields.password = {
          validators: {
            notEmpty: { message: 'Please enter your password' },
            stringLength: { min: 8, message: 'Password must be at least 8 characters' },
          },
        };
      }

      const confirmationName = form.querySelector('[name="password_confirmation"]')
        ? 'password_confirmation'
        : (form.querySelector('[name="confirm-password"]') ? 'confirm-password' : null);

      if (confirmationName) {
        fields[confirmationName] = {
          validators: {
            notEmpty: { message: 'Please confirm password' },
            identical: {
              compare: () => form.querySelector('[name="password"]')?.value || '',
              message: 'The password and its confirmation do not match',
            },
            stringLength: { min: 8, message: 'Password must be at least 8 characters' },
          },
        };
      }

      if (form.querySelector('[name="terms"]')) {
        fields.terms = {
          validators: {
            notEmpty: { message: 'Please agree to terms & conditions' },
          },
        };
      }

      return fields;
    }

    if (formAuthentication && typeof FormValidation !== 'undefined') {
      const register = isRegisterForm(formAuthentication);
      const plugins = {
        trigger: new FormValidation.plugins.Trigger(),
        bootstrap5: new FormValidation.plugins.Bootstrap5({
          eleValidClass: '',
          rowSelector: '.form-control-validation',
        }),
        submitButton: new FormValidation.plugins.SubmitButton(),
        autoFocus: new FormValidation.plugins.AutoFocus(),
      };

      if (!register) {
        plugins.defaultSubmit = new FormValidation.plugins.DefaultSubmit();
      }

      const fv = FormValidation.formValidation(formAuthentication, {
        fields: validatorsFor(formAuthentication),
        plugins,
        init: instance => {
          instance.on('plugins.message.placed', e => {
            if (e.element.parentElement.classList.contains('input-group')) {
              e.element.parentElement.insertAdjacentElement('afterend', e.messageElement);
            }
          });
        },
      });

      if (register) {
        fv.on('core.form.valid', () => submitRegister(formAuthentication));
      }
    } else if (formAuthentication && isRegisterForm(formAuthentication)) {
      formAuthentication.addEventListener('submit', event => {
        event.preventDefault();
        submitRegister(formAuthentication);
      });
    }

    const numeralMaskElements = document.querySelectorAll('.numeral-mask');
    const formatNumeral = value => value.replace(/[^+0-9().\-\s]/g, '');

    if (numeralMaskElements.length > 0) {
      numeralMaskElements.forEach(numeralMaskEl => {
        numeralMaskEl.addEventListener('input', event => {
          numeralMaskEl.value = formatNumeral(event.target.value);
        });
      });
    }
  })();
});