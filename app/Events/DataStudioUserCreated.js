'use strict';
export default class DataStudioUserCreated { static name = 'data-studio-user:created'; constructor(payload = {}) { this.payload = Object.freeze({ ...payload }); this.occurredAt = new Date().toISOString(); Object.freeze(this); } }
