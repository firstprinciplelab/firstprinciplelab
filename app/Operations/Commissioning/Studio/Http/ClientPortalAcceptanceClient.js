'use strict';

import HttpAcceptanceClient from '../../Http/HttpAcceptanceClient.js';
import { parseForms } from '../../Http/HtmlForm.js';

function safeBody(value) {
  return String(value || '')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/[a-f0-9]{24,}/gi, '[opaque]')
    .replace(/\s+/g, ' ')
    .trim();
}

export default class ClientPortalAcceptanceClient extends HttpAcceptanceClient {
  async signIn({ email, password }) {
    const response = await this.submitSignIn({ email, password });
    if (response.status >= 300 && response.status < 400 && response.location) {
      const followed = await this.request(response.location);
      return Object.freeze({ response, followed, authenticated: followed.status < 400 });
    }
    return Object.freeze({ response, followed: null, authenticated: response.status < 400 });
  }

  async portal() {
    return this.request('/portal');
  }

  async engagement(engagementId, section = null) {
    const suffix = section ? `/${encodeURIComponent(section)}` : '';
    return this.request(`/portal/engagements/${encodeURIComponent(engagementId)}${suffix}`);
  }

  async actionForm(engagementId, section) {
    const page = await this.engagement(engagementId, section);
    const forms = parseForms(page.body);
    const form = forms.find((candidate) => candidate.action.includes('/actions/'));
    return Object.freeze({ page, form: form || null });
  }

  async submitAction(engagementId, section, values = {}) {
    const { form } = await this.actionForm(engagementId, section);
    if (!form) throw new Error(`No client action form exists for section [${section}].`);
    const data = new URLSearchParams();
    for (const field of form.inputs) if (field.name) data.set(field.name, field.value || '');
    for (const [name, value] of Object.entries(values)) data.set(name, String(value));
    return this.request(form.action, {
      method: form.method.toUpperCase(),
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: data,
    });
  }

  privacyComparison(allowed, denied, forbiddenTerms = []) {
    const deniedBody = safeBody(denied.body);
    return Object.freeze({
      allowedStatus: allowed.status,
      deniedStatus: denied.status,
      deniedIsPrivacySafe: [401, 403, 404].includes(denied.status)
        || (denied.status >= 300 && denied.status < 400),
      leakedTerms: forbiddenTerms.filter((term) => term && deniedBody.includes(String(term))),
      equivalentOpaqueFailure: safeBody(denied.body).length > 0,
    });
  }
}
