'use strict';
import { redact } from '../support/index.js';
export class ModelRuntimeDiagnostics { inspect(modelClass) { return Object.freeze({ ok: Boolean(modelClass), className: modelClass?.name || null, collection: modelClass?.collectionName || null, clientConfigured: Boolean(modelClass?._client), database: modelClass?._dbName || null, schema: redact(modelClass?.schema || null) }); } }
export default ModelRuntimeDiagnostics;
