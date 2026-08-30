

'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getOnboardingRuntime } from '#app/Onboarding/Runtime/OnboardingRuntime.js';
import { requestInput, param } from '#app/Onboarding/Http/onboardingRequest.js';

const PRIVATE_HEADERS = Object.freeze({
  'Cache-Control': 'no-store, private',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
});

function expected(invitation) {
  return {
    purpose: 'invitation.accept',
    organizationId: invitation.organizationId,
    resourceId: invitation.id,
    revision: String(invitation.version || 1),
  };
}

export default class InvitationAcceptanceController extends Controller {
  async show(req) {
    try {
      const runtime = await getOnboardingRuntime();
      const token = param(req, 'token');
      const record = await runtime.invitations.inspect(token);
      const csrf = runtime.csrf.issue(expected(record.invitation));
      return this.viewResult('auth.invitations.show', {
        title: 'Institutional invitation — First Principle Lab', token,
        invitation: record.invitation, csrf, error: null,
      }, 200, PRIVATE_HEADERS);
    } catch (error) {
      return this.viewResult('auth.invitations.invalid', {
        title: 'Invitation unavailable — First Principle Lab', error: error.message,
      }, error.status || 410, PRIVATE_HEADERS);
    }
  }

  async accept(req) {
    const runtime = await getOnboardingRuntime();
    const token = param(req, 'token');
    const input = await requestInput(req);
    try {
      const inspected = await runtime.invitations.inspect(token);
      runtime.csrf.verify(input._csrf, expected(inspected.invitation));
      const result = await runtime.invitations.accept(token, input);
      return this.viewResult('auth.invitations.accepted', {
        title: 'Invitation accepted — First Principle Lab', result,
      }, 200, PRIVATE_HEADERS);
    } catch (error) {
      let invitation = null; let csrf = null;
      try {
        const inspected = await runtime.invitations.inspect(token);
        invitation = inspected.invitation;
        csrf = runtime.csrf.issue(expected(invitation));
      } catch {}
      return this.viewResult('auth.invitations.show', {
        title: 'Institutional invitation — First Principle Lab', token,
        invitation, csrf, error: error.message,
      }, error.status || 422, PRIVATE_HEADERS);
    }
  }
}
