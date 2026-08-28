'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import IdentityCsrf from '#app/Identity/Security/IdentityCsrf.js';
import { requestInput, queryValue } from '#app/Identity/Http/identityRequest.js';
import { IdentityError } from '#app/Identity/Errors/IdentityErrors.js';

export default class IdentityController extends Controller {
  async showSignIn(req) {
    const runtime = await getInstitutionalRuntime({ request: req });
    const existing = await runtime.identity.resolveActor(req, { required: false });
    if (existing) return this.redirectResult('/workspace', 302);
    const csrf = await new IdentityCsrf({ session: runtime.session }).issue(req);
    return this.viewResult('auth.sign-in', {
      title: 'Sign in — First Principle Lab',
      description: 'Authenticate to enter the First Principle Lab institutional workspace.',
      csrf, returnTo: queryValue(req, 'return', '/workspace'), error: null,
    });
  }

  async signIn(req) {
    const runtime = await getInstitutionalRuntime({ request: req });
    const input = await requestInput(req);
    try {
      await new IdentityCsrf({ session: runtime.session }).verify(req, input._csrf);
      await runtime.identity.signIn(req, { email: input.email, password: input.password });
      const target = String(input.returnTo || '/workspace');
      return this.redirectResult(target.startsWith('/workspace') ? target : '/workspace', 303);
    } catch (error) {
      const csrf = await new IdentityCsrf({ session: runtime.session }).issue(req);
      const safe = error instanceof IdentityError ? error : null;
      return this.viewResult('auth.sign-in', {
        title: 'Sign in — First Principle Lab', description: 'Authenticate to enter the First Principle Lab institutional workspace.',
        csrf, returnTo: String(input.returnTo || '/workspace'), error: safe?.message || 'Sign-in could not be completed.', email: String(input.email || ''),
      }, { status: safe?.status || 422 });
    }
  }

  async signOut(req) {
    const runtime = await getInstitutionalRuntime({ request: req });
    const input = await requestInput(req);
    await new IdentityCsrf({ session: runtime.session }).verify(req, input._csrf);
    const actor = await runtime.identity.resolveActor(req, { required: false });
    await runtime.identity.signOut(req, actor);
    return this.redirectResult('/sign-in', 303);
  }
}
