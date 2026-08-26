'use strict';

import { HelperContext } from '../context/HelperContext.js';

export class HelperContextHarness {
  constructor(runtime, values = {}) {
    if (!runtime) throw new TypeError('HelperContextHarness requires a runtime.');
    this.runtime = runtime;
    this.values = { app: runtime.app, container: runtime.app?.container || runtime.app, ...values };
  }
  context(extra = {}) {
    const values = { ...this.values, ...extra };
    return this.runtime.contextAdapter?.current?.(values) || new HelperContext(values);
  }
  helpers(extra = {}) { return this.runtime.bind(this.context(extra)); }
  invoke(name, ...args) { return this.runtime.invokeWithContext(this.context(), name, ...args); }
  invokeAsync(name, ...args) { return this.runtime.invokeAsyncWithContext(this.context(), name, ...args); }
  http(request = {}, response = {}, extra = {}) { return new HelperContextHarness(this.runtime, { ...this.values, ...extra, kind: 'http', protocol: 'http', scope: 'request', request, response }); }
  connection(connection = {}, extra = {}) { return new HelperContextHarness(this.runtime, { ...this.values, ...extra, kind: connection.protocol || 'connection', protocol: connection.protocol || 'ws', scope: 'connection', connection }); }
  message(connection = {}, message = {}, extra = {}) { return new HelperContextHarness(this.runtime, { ...this.values, ...extra, kind: 'message', protocol: connection.protocol || message.protocol || 'ws', scope: 'message', connection, message }); }
  job(job = {}, extra = {}) { return new HelperContextHarness(this.runtime, { ...this.values, ...extra, kind: 'job', protocol: 'job', scope: 'job', job }); }
  tenant(tenantId, extra = {}) { return new HelperContextHarness(this.runtime, { ...this.values, ...extra, tenantId, tenant: tenantId, scope: 'tenant' }); }
  principal(principal, extra = {}) { return new HelperContextHarness(this.runtime, { ...this.values, ...extra, principal, user: principal }); }
}
export default HelperContextHarness;
