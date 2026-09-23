'use strict';

import WorkflowRegistry from '#app/Workflow/Runtime/WorkflowRegistry.js';
import WorkflowEngine from '#app/Workflow/Runtime/WorkflowEngine.js';
import WorkflowInstance from '#app/Workflow/Contracts/WorkflowInstance.js';
import TransitionCommand from '#app/Workflow/Contracts/TransitionCommand.js';
import WorkflowActor from '#app/Workflow/Authorization/WorkflowActor.js';
import STUDIO_ARTIFACT_WORKFLOW_V1 from '../Definitions/StudioArtifactWorkflowV1.js';
import StudioArtifactWorkflowPolicy from '../Authorization/StudioArtifactWorkflowPolicy.js';
import StudioArtifactRequirementEvaluator from './StudioArtifactRequirementEvaluator.js';
import ClientArtifactProjectionCompiler from './ClientArtifactProjectionCompiler.js';
import { workflowInstanceId } from '#app/Files/Support/ids.js';
import { sha256 } from '#app/Files/Support/canonical.js';

export class StudioArtifactWorkflowRuntime {
  constructor(options = {}) {
    this.repository = options.workflowRepository;
    this.files = options.fileRepository;
    this.classification = options.classification;
    this.events = options.events || null;
    this.registry = new WorkflowRegistry();
    this.registry.register(STUDIO_ARTIFACT_WORKFLOW_V1);
    this.policy = new StudioArtifactWorkflowPolicy();
    this.requirements = new StudioArtifactRequirementEvaluator({ classification: this.classification });
    this.projectionCompiler = new ClientArtifactProjectionCompiler();
    this.engine = new WorkflowEngine({
      registry: this.registry,
      repository: this.repository,
      policy: this.policy,
      requirements: this.requirements,
      projectionCompiler: this.projectionCompiler,
      subjectProvider: (versionId, context) => this.subject(versionId, context),
      events: this.events,
    });
  }

  async boot() {
    await this.repository.saveDefinition(STUDIO_ARTIFACT_WORKFLOW_V1);
    return this;
  }

  actor(input = {}) {
    return input instanceof WorkflowActor ? input : new WorkflowActor(input);
  }

  systemActor(organizationId) {
    return new WorkflowActor({
      id: 'fpl-file-system', name: 'First Principle Lab File System',
      organizationId, roles: ['file.system', 'workflow.administrator'],
      permissions: ['studio.files.**', 'studio.artifacts.**'], authenticated: true,
    });
  }

  async ensureInstance(asset, version, actor) {
    const existing = await this.repository.findInstanceBySubject('studio-artifact-version', version.id);
    if (existing) return existing;
    const instance = new WorkflowInstance({
      id: version.workflowInstanceId || workflowInstanceId(version.id),
      definitionId: STUDIO_ARTIFACT_WORKFLOW_V1.id,
      definitionVersion: STUDIO_ARTIFACT_WORKFLOW_V1.version,
      definitionFingerprint: STUDIO_ARTIFACT_WORKFLOW_V1.fingerprint,
      subjectType: 'studio-artifact-version',
      subjectId: version.id,
      subjectRevision: String(version.sequence),
      subjectFingerprint: sha256({
        id: version.id, assetId: version.assetId, sequence: version.sequence,
        originalName: version.originalName, declaredMimeType: version.declaredMimeType,
      }),
      organizationId: asset.organizationId,
      state: 'UPLOAD_INTENT', version: 1,
      authorId: version.createdBy,
      createdBy: actor.id,
      createdAt: version.createdAt,
      updatedAt: version.updatedAt,
      metadata: { assetId: asset.id, engagementId: asset.scopeId },
    });
    try { return await this.repository.createInstance(instance); }
    catch (error) {
      const recovered = await this.repository.findInstanceBySubject('studio-artifact-version', version.id);
      if (recovered) return recovered;
      throw error;
    }
  }

  async transition(versionId, transitionId, input = {}) {
    const instance = await this.repository.findInstanceBySubject('studio-artifact-version', versionId);
    if (!instance) throw new Error(`File workflow instance for '${versionId}' was not found.`);
    const result = await this.engine.execute(new TransitionCommand({
      instanceId: instance.id,
      transitionId,
      expectedVersion: input.expectedVersion || instance.version,
      idempotencyKey: input.idempotencyKey,
      actor: this.actor(input.actor),
      reason: input.reason,
      payload: input.payload,
      requestId: input.requestId,
      correlationId: input.correlationId,
    }));
    const current = await this.files.getVersion(versionId);
    if (current && current.state !== result.instance.state) {
      try {
        await this.files.updateVersion(current.id, current.recordVersion, {
          state: result.instance.state,
          workflowVersion: result.instance.version,
        });
      } catch {
        // The workflow repository is authoritative; a later reconciliation can refresh the projection.
      }
    }
    return result;
  }

  async snapshot(versionId) {
    const instance = await this.repository.findInstanceBySubject('studio-artifact-version', versionId);
    return instance ? this.repository.snapshot(instance.id) : null;
  }

  async subject(versionId, context = {}) {
    const version = await this.files.getVersion(versionId);
    if (!version) return null;
    const asset = await this.files.getAsset(version.assetId);
    const actor = context?.command?.actor || null;
    const actorGrant = actor?.organizationId
      ? await this.files.findActiveGrant({
        versionId: version.id,
        subjectType: 'ORGANIZATION',
        subjectId: String(actor.organizationId),
      })
      : null;
    const clientGrant = asset?.clientOrganizationId
      ? await this.files.findActiveGrant({
        versionId: version.id,
        subjectType: 'ORGANIZATION',
        subjectId: String(asset.clientOrganizationId),
      })
      : null;
    const acknowledgement = actor?.id
      ? await this.files.findAcknowledgement({ versionId: version.id, actorId: String(actor.id) })
      : null;
    return Object.freeze({ asset, version, actorGrant, clientGrant, acknowledgement });
  }
}

export default StudioArtifactWorkflowRuntime;
