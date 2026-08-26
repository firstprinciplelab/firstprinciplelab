'use strict';

import ClientProtocolRouteOperator from '../core/ClientProtocolRouteOperator.js';

export class ClientTcpRouteOperator extends ClientProtocolRouteOperator {
  async call(payload, options = {}) { return await this.request(payload, options); }
  async emit(payload, options = {}) {
    const mode = String(this.routeDefinition?.ackPolicy?.mode || 'none') === 'required' ? 'request' : 'notify';
    return await this.execute(mode, payload, options);
  }
}

export default ClientTcpRouteOperator;
