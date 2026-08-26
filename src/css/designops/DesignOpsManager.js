'use strict';
import { DesignSystemRepository } from './DesignSystemRepository.js';
import { DesignSystemApprovalWorkflow } from './DesignSystemApprovalWorkflow.js';
import { DesignSystemPolicyEngine } from './DesignSystemPolicyEngine.js';
import { DesignTokenMigrationPlanner } from './DesignTokenMigrationPlanner.js';
import { DesignTokenCompatibilityAnalyzer } from './DesignTokenCompatibilityAnalyzer.js';
import { DesignSystemAuditTrail } from './DesignSystemAuditTrail.js';
import { TenantThemeRolloutManager } from './TenantThemeRolloutManager.js';
import { DesignSystemReleaseManager } from './DesignSystemReleaseManager.js';
import { deepFreeze } from '../intelligence/support.js';
export class DesignOpsManager {
  constructor(options = {}) { this.repository = options.repository || new DesignSystemRepository(options); this.approvals = options.approvals || new DesignSystemApprovalWorkflow(options.approval); this.policies = options.policies || new DesignSystemPolicyEngine(options.policy); this.migrations = options.migrations || new DesignTokenMigrationPlanner(); this.compatibility = options.compatibility || new DesignTokenCompatibilityAnalyzer(); this.audit = options.audit || new DesignSystemAuditTrail(options.auditOptions); this.rollouts = options.rollouts || new TenantThemeRolloutManager({ ...options.rollout, maxRollouts: options.maxRollouts, distribution: options.distribution }); this.releases = options.releases || new DesignSystemReleaseManager({ repository: this.repository, approvals: this.approvals, policies: this.policies, migrations: this.migrations, compatibility: this.compatibility, audit: this.audit, rollouts: this.rollouts, protocol: options.protocol, maxReleases: options.maxReleases }); }
  branch(name, options = {}) { return this.repository.createBranch(name, options).snapshot(); }
  commit(document, options = {}) { return this.repository.commit(document, options); }
  diff(left, right) { return this.repository.diff(left, right); }
  createRelease(versionId, options = {}) { return this.releases.create(versionId, options); }
  approveRelease(id, options = {}) { return this.releases.approve(id, options); }
  canaryRelease(id, tenants, options = {}) { return this.releases.canary(id, tenants, options); }
  promoteRelease(id, options = {}) { return this.releases.promote(id, options); }
  rollbackRelease(id, options = {}) { return this.releases.rollback(id, options); }
  snapshot() { return deepFreeze({ repository: this.repository.snapshot(), releases: this.releases.list(), rollouts: this.rollouts.snapshot(), audit: this.audit.verify() }); }
}
export default DesignOpsManager;
