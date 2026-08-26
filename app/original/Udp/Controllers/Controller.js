'use strict';
import { ProtocolController } from '../../../src/routes/core/ProtocolController.js';
export default class Controller extends ProtocolController {
  peer(request) { return request.peer; }
  address(request) { return request.rinfo?.address || null; }
  port(request) { return request.rinfo?.port || null; }
  validated(request) { return request.validated === true; }
}
