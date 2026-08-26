'use strict';

import { redact, sha256, stableStringify } from './support.js';

export class SecurityEvidenceBundle {
  build(input = {}) {
    const payload = {
      schemaVersion: 1,
      environment: String(input.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development'),
      manifest: input.manifest?.buildId || input.manifest || null,
      baseline: redact(input.baseline || null),
      posture: redact(input.posture || null),
      modules: redact(input.modules || []),
      controls: redact(input.controls || []),
      incidents: redact(input.incidents || []),
    };
    return { ...payload, fingerprint: sha256(stableStringify(payload)) };
  }
}

export class SecurityReleaseGate {
  evaluate(input = {}) {
    const blockers = [];
    if (input.manifest?.ok === false) blockers.push({ code: 'SECURITY_RELEASE_MANIFEST', message: 'Security manifest verification failed.' });
    if (input.baseline?.ok === false) blockers.push({ code: 'SECURITY_RELEASE_BASELINE', message: 'Security baseline verification failed.' });
    if (input.posture?.ok === false) blockers.push({ code: 'SECURITY_RELEASE_POSTURE', message: 'Security posture gate failed.' });
    if ((input.exceptions || []).some((entry) => entry.expired)) blockers.push({ code: 'SECURITY_RELEASE_EXCEPTION_EXPIRED', message: 'An expired Security exception exists.' });
    return { ok: blockers.length === 0, blockers, evidence: input.evidence || null };
  }
}

export class SecurityReportBuilder {
  build(input = {}) {
    const issues = [...(input.issues || [])];
    return {
      schemaVersion: 1,
      title: String(input.title || 'RawNode Security Report'),
      environment: String(input.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development'),
      ok: !issues.some((issue) => ['error', 'critical'].includes(issue.severity)),
      summary: {
        errors: issues.filter((issue) => ['error', 'critical'].includes(issue.severity)).length,
        warnings: issues.filter((issue) => issue.severity === 'warning').length,
        findings: issues.length,
      },
      issues: redact(issues),
      sections: redact(input.sections || {}),
    };
  }
}

export class SecurityRemediationPlan {
  build(issues = []) {
    return {
      schemaVersion: 1,
      actions: issues.map((issue, index) => ({
        id: `remediation-${index + 1}`,
        code: issue.code || null,
        severity: issue.severity || 'warning',
        module: issue.module || null,
        action: issue.remediation || `Resolve ${issue.code || 'finding'}.`,
        automatic: false,
      })),
    };
  }
}
