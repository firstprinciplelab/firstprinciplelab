'use strict';
export default class HandleIntegrityFailure { constructor(app) { this.app = app; } async handle(event) { return this.app.resolve('storage.events').dispatch('storage:asset:quarantine-requested', { assetId: event?.assetId, reason: 'integrity-failure' }); } }
