'use strict';

import ClientProtocolRouteOperator from '../core/ClientProtocolRouteOperator.js';

export class ClientUdpRouteOperator extends ClientProtocolRouteOperator {
  async datagram(payload, options = {}) { return await this.send(payload, options); }
  async correlate(payload, options = {}) { return await this.request(payload, options); }
}

export default ClientUdpRouteOperator;
