'use strict';

import * as UdpModule from '#udp';
import { withUdpRoutes } from './withUdpRoutes.js';

const BaseUdpClient = UdpModule.RawNodeClient || UdpModule.Client || UdpModule.default;

export class RoutedUdpClient extends BaseUdpClient {
  constructor(...args) {
    super(...args);
    withUdpRoutes(this);
  }
}

export default RoutedUdpClient;
