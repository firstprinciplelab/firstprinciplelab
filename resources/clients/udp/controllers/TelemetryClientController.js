'use strict';
export default class TelemetryClientController { constructor(store=null){this.store=store;} async configurationChanged(request){request.signal?.throwIfAborted?.();this.store?.configuration?.set?.(request.payload);return request.payload;} }
