export class ResolveTenant{async handle(req,_res,next){const tenantId=req.headers?.['x-tenant-id']||req.user?.tenantId;if(!tenantId)throw Object.assign(new Error('Tenant context is required.'),{code:'TENANT_REQUIRED',status:400});req.tenantId=String(tenantId);return next();}}
export default ResolveTenant;
