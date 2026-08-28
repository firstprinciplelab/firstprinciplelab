'use strict';

import CommissioningReport from './CommissioningReport.js';
import RuntimeBindingProbe from './RuntimeBindingProbe.js';
import ConfigurationProbe from './ConfigurationProbe.js';
import MigrationProbe from './MigrationProbe.js';
import IdentityProbe from './IdentityProbe.js';
import WorkflowProbe from './WorkflowProbe.js';
import ProjectionProbe from './ProjectionProbe.js';
import HttpAcceptanceProbe from './HttpAcceptanceProbe.js';
import RecoveryDrill from './RecoveryDrill.js';

async function loadConfig(modulePath) {
  try {
    const namespace = await import(modulePath);
    return namespace.default || namespace;
  } catch {
    return {};
  }
}

export default class InstitutionalCommissioner {
  constructor({
    root,
    configuration,
    institutionalConfiguration = null,
    workflowConfiguration = null,
  } = {}) {
    this.root = root || process.cwd();
    this.configuration = configuration;
    this.institutionalConfiguration = institutionalConfiguration;
    this.workflowConfiguration = workflowConfiguration;
  }

  async run({
    commissioningContext,
    includeHttp = false,
    includeRecovery = false,
  } = {}) {
    const report = new CommissioningReport({ root: this.root });

    const institutional = this.institutionalConfiguration
      || await loadConfig(new URL('../../../config/institutional.js', import.meta.url).href);

    const workflow = this.workflowConfiguration
      || await loadConfig(new URL('../../../config/workflow.js', import.meta.url).href);

    const services = commissioningContext.services;
    const runtime = commissioningContext.runtime || commissioningContext.context?.runtime || null;

    await new ConfigurationProbe({
      configuration: this.configuration,
      institutional,
      workflow,
    }).run({ report });

    await new RuntimeBindingProbe().run({ report, services });

    await new MigrationProbe({
      expectedCollections: this.configuration.criticalCollections,
    }).run({ report, services });

    await new IdentityProbe({
      ownerEmail: this.configuration.ownerEmail,
    }).run({ report, runtime });

    await new WorkflowProbe({
      instanceId: this.configuration.workflowInstanceId,
      subjectId: this.configuration.workflowSubjectId,
    }).run({ report, runtime });

    await new ProjectionProbe({
      root: this.root,
      subjectId: this.configuration.workflowSubjectId,
    }).run({ report, runtime });

    if (includeHttp || this.configuration.requireHttpAcceptance) {
      await new HttpAcceptanceProbe({
        baseUrl: this.configuration.baseUrl,
        timeoutMs: this.configuration.requestTimeoutMs,
        required: this.configuration.requireHttpAcceptance,
      }).run({ report });
    } else {
      report.skipped(
        'http.authentication',
        'Browser-level authentication and workspace acceptance',
        'HTTP acceptance was not requested for this run.',
      );
    }

    if (includeRecovery || this.configuration.requireRecoveryProof) {
      await new RecoveryDrill({
        root: this.root,
        backupFile: this.configuration.backupFile,
        restoreContextModule: this.configuration.restoreContextModule,
        required: this.configuration.requireRecoveryProof,
      }).run({ report });
    } else {
      report.skipped(
        'recovery.restore',
        'Isolated backup and restore proof',
        'Recovery acceptance was not requested for this run.',
      );
    }

    report
      .setEvidence('runtimeAvailable', Boolean(runtime))
      .setEvidence('environment', process.env.NODE_ENV || 'development')
      .complete();

    const output = await report.write(this.configuration.reportDirectory);

    return Object.freeze({
      report: report.toJSON(),
      output,
      accepted: report.accepted,
    });
  }
}
