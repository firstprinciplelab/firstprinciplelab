'use strict';

export { AccessManager } from './AccessManager.js';
export { AccessServiceProvider } from './AccessServiceProvider.js';
export { AccessRegistrar } from './AccessRegistrar.js';
export { PermissionResolver } from './PermissionResolver.js';
export { PermissionMatcher } from './PermissionMatcher.js';
export { RoleHierarchy } from './RoleHierarchy.js';
export { AccessDecision } from './AccessDecision.js';
export { AccessResponse } from './AccessResponse.js';
export { AccessAudit } from './AccessAudit.js';
export { AccessMetrics } from './AccessMetrics.js';
export { AccessCache } from './AccessCache.js';
export { AccessContext } from './AccessContext.js';
export { AccessError, AccessDeniedError, AccessConfigurationError, AccessInputError } from './AccessError.js';

export { Role } from './models/Role.js';
export { Permission } from './models/Permission.js';
export { RoleRepository } from './repositories/RoleRepository.js';
export { PermissionRepository } from './repositories/PermissionRepository.js';
export { AssignmentRepository } from './repositories/AssignmentRepository.js';



export { AccessDoctorCommand } from './console/AccessDoctorCommand.js';
export { AccessCacheClearCommand } from './console/AccessCacheClearCommand.js';
export { AccessSyncCommand } from './console/AccessSyncCommand.js';
export { MakeRoleCommand } from './console/MakeRoleCommand.js';
export { MakePermissionCommand } from './console/MakePermissionCommand.js';

// export { createRoleMiddleware } from './middleware/role.js';
// export { createPermissionMiddleware } from './middleware/permission.js';
// export { createCanMiddleware } from './middleware/can.js';
// export { createCanAnyMiddleware } from './middleware/canAny.js';
// export { createCanAllMiddleware } from './middleware/canAll.js';



export { createRoleMiddleware } from './middleware/role.js';
export { createPermissionMiddleware } from './middleware/permission.js';
export { createCanMiddleware } from './middleware/can.js';
export { createCanAnyMiddleware } from './middleware/canAny.js';
export { createCanAllMiddleware } from './middleware/canAll.js';
export { createAdminMiddleware } from './middleware/admin.js';

export { PolicyRegistry } from './policies/PolicyRegistry.js';

export { HasRoles } from './support/HasRoles.js';
export { HasPermissions } from './support/HasPermissions.js';
export { Authorizable } from './support/Authorizable.js';
export { default } from '../../config/access.js';
export * from './support/normalize.js';
export * from './support/wildcard.js';
export * from './support/decorators.js';
