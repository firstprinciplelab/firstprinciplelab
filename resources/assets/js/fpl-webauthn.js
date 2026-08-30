
'use strict';

const bytes = (value) => {
  if (value instanceof ArrayBuffer) return value;
  if (ArrayBuffer.isView(value)) return value.buffer;
  const text = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(text.padEnd(Math.ceil(text.length / 4) * 4, '='));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0)).buffer;
};
const b64 = (value) => {
  const view = new Uint8Array(value instanceof ArrayBuffer ? value : value?.buffer || value);
  let binary = '';
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
function publicKeyOptions(input) {
  const value = structuredClone(input || {});
  if (value.challenge) value.challenge = bytes(value.challenge);
  if (value.user?.id) value.user.id = bytes(value.user.id);
  for (const item of value.excludeCredentials || []) if (item.id) item.id = bytes(item.id);
  for (const item of value.allowCredentials || []) if (item.id) item.id = bytes(item.id);
  return value;
}
function credentialJSON(credential) {
  const response = credential.response || {};
  return {
    id: credential.id, type: credential.type, rawId: b64(credential.rawId),
    response: {
      clientDataJSON: b64(response.clientDataJSON),
      attestationObject: response.attestationObject ? b64(response.attestationObject) : undefined,
      authenticatorData: response.authenticatorData ? b64(response.authenticatorData) : undefined,
      signature: response.signature ? b64(response.signature) : undefined,
      userHandle: response.userHandle ? b64(response.userHandle) : null,
    },
    clientExtensionResults: credential.getClientExtensionResults?.() || {},
  };
}
async function post(url, body) {
  const response = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.error?.message || payload?.message || 'Security-factor operation failed.');
  return payload;
}
function status(message) {
  const node = document.querySelector('[data-fpl-factor-status],[data-fpl-step-up-status]');
  if (node) node.textContent = String(message || '');
}
async function enrollPasskey(button) {
  const csrf = button.dataset.csrf;
  const options = await post('/workspace/security/factors/passkeys/options', { _csrf: csrf });
  const credential = await navigator.credentials.create({ publicKey: publicKeyOptions(options.publicKey || options) });
  const result = await post('/workspace/security/factors/passkeys', {
    _csrf: csrf, challengeId: options.challengeId,
    credential: credentialJSON(credential),
  });
  status(result?.ok === false ? 'Passkey enrollment was not accepted.' : 'Passkey enrolled.');
  return result;
}
async function enrollMfa(button) {
  const csrf = button.dataset.csrf;
  const enrollment = await post('/workspace/security/factors/mfa', { _csrf: csrf });
  const target = document.querySelector('[data-fpl-mfa-enrollment]');
  if (target) {
    target.hidden = false;
    target.textContent = enrollment.provisioningUri || enrollment.secret || 'Use the provisioning details returned by your authenticator application.';
  }
  const recoveryCodes = Array.isArray(enrollment.recoveryCodes) ? enrollment.recoveryCodes : [];
  const code = prompt('Enter the verification code from your authenticator application') || '';
  const result = await post('/workspace/security/factors/mfa/verify', { _csrf: csrf, code });
  const accepted = result === true || result?.ok === true;
  status(accepted ? 'MFA enrolled.' : 'MFA enrollment was not confirmed.');
  if (accepted && recoveryCodes.length && target) target.textContent = `Recovery codes — store these securely now:\n${recoveryCodes.join('\n')}`;
  return result;
}
async function stepUp(button, factor) {
  const input = {
    _csrf: button.dataset.csrf, factor, action: button.dataset.action,
    subjectId: button.dataset.subject, subjectRevision: button.dataset.revision,
    returnTo: button.dataset.return,
  };
  const started = await post('/step-up/begin', input);
  if (factor === 'passkey') {
    const options = started.options?.publicKey || started.options;
    const credential = await navigator.credentials.get({ publicKey: publicKeyOptions(options) });
    input.challengeId = started.challenge.id;
    input.factorChallengeId = options?.challengeId || started.options?.challengeId;
    input.response = credentialJSON(credential);
  } else {
    input.challengeId = started.challenge.id;
    input.response = { code: prompt('Enter your verification code') || '' };
  }
  const result = await post('/step-up/verify', input);
  location.assign(result.returnTo || input.returnTo || '/workspace');
}

document.addEventListener('click', async (event) => {
  const button = event.target.closest?.('[data-fpl-passkey-enroll],[data-fpl-mfa-enroll],[data-fpl-passkey-step-up],[data-fpl-mfa-step-up]');
  if (!button) return;
  button.disabled = true;
  try {
    if (button.matches('[data-fpl-passkey-enroll]')) await enrollPasskey(button);
    else if (button.matches('[data-fpl-mfa-enroll]')) await enrollMfa(button);
    else await stepUp(button, button.matches('[data-fpl-mfa-step-up]') ? 'mfa' : 'passkey');
  } catch (error) { status(error.message); }
  finally { button.disabled = false; }
});
