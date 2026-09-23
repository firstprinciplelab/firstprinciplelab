'use strict';

import StudioEnvironmentCheck from './Checks/StudioEnvironmentCheck.js';
import StudioPersistenceCheck from './Checks/StudioPersistenceCheck.js';
import StudioRouteSecurityCheck from './Checks/StudioRouteSecurityCheck.js';
import ClientActorReadinessCheck from './Checks/ClientActorReadinessCheck.js';
import ClientProjectionIsolationCheck from './Checks/ClientProjectionIsolationCheck.js';
import ClientHttpAcceptanceCheck from './Checks/ClientHttpAcceptanceCheck.js';
import ClientActionIntegrityCheck from './Checks/ClientActionIntegrityCheck.js';
import StudioRestartDurabilityCheck from './Checks/StudioRestartDurabilityCheck.js';
import StudioRecoveryReadinessCheck from './Checks/StudioRecoveryReadinessCheck.js';

export function studioClientPortalAcceptanceChecks() {
  return [
    new StudioEnvironmentCheck(),
    new StudioPersistenceCheck(),
    new StudioRouteSecurityCheck(),
    new ClientActorReadinessCheck(),
    new ClientProjectionIsolationCheck(),
    new ClientHttpAcceptanceCheck(),
    new ClientActionIntegrityCheck(),
    new StudioRestartDurabilityCheck(),
    new StudioRecoveryReadinessCheck(),
  ];
}

export default studioClientPortalAcceptanceChecks;
