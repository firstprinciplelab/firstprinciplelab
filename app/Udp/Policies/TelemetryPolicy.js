'use strict';
export default class TelemetryPolicy { ingest(user, resource){return Boolean(user?.id&&resource?.tenantId&&String(user.tenantId)===String(resource.tenantId));} }
