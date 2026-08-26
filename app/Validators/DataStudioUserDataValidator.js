'use strict';
export default Object.freeze({
  tenant_id: Object.freeze({ type: 'objectId', required: true }),
  email: Object.freeze({ type: 'email', required: true, maxBytes: 320 }),
  name: Object.freeze({ type: 'string', required: true, maxBytes: 255 }),
  status: Object.freeze({ type: 'string', required: true, enum: ['active','suspended','pending'] }),
});
