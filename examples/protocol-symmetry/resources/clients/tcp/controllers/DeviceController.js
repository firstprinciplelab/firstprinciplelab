'use strict';
export default class DeviceController {
  configUpdated(request) { console.log('[TCP] config updated', request.payload); }
  command(request) { console.log('[TCP] command', request.payload); }
}
