'use strict';
export default class DeviceController {
  command(request) { console.log('[UDP] command', request.params, request.payload); }
}
