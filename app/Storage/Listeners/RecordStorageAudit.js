'use strict';
export default class RecordStorageAudit { constructor(app) { this.app = app; } async handle(event) { return this.app.resolve('logger')?.info?.('[StorageAudit]', { event: event?.event, assetId: event?.assetId, tenantId: event?.tenantId }); } }
