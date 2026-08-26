'use strict';

import * as TcpModule from '#tcp';
import { withTcpRoutes } from './withTcpRoutes.js';

const BaseRpcClient = TcpModule.RpcClient || TcpModule.TcpClient || TcpModule.Client || TcpModule.default;

export class RoutedRpcClient extends BaseRpcClient {
  constructor(...args) {
    super(...args);
    withTcpRoutes(this);
  }
}

export default RoutedRpcClient;
