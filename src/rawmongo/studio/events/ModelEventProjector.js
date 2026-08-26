'use strict';
export class ModelEventProjector { project(model, event, changes = {}) { return Object.freeze({ event, model: model?.constructor?.name || model?.modelName || null, id: model?.id || model?._id || null, tenantId: model?.tenant_id || null, changes, occurredAt: new Date().toISOString() }); } }
export default ModelEventProjector;
