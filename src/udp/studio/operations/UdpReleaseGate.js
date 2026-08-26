'use strict';

function issueIsBlocking(issue) {
  return ['error', 'critical', 'breaking'].includes(String(issue?.severity || '').toLowerCase());
}

export class UdpReleaseGate {
  constructor(options = {}) {
    this.validator = options.validator || null;
    this.manifest = options.manifest || null;
    this.parity = options.parity || null;
    this.serverGraph = options.serverGraph || null;
    this.clientGraph = options.clientGraph || null;
  }

  async evaluate(context = {}) {
    let validation = context.validation || null;
    let parity = context.parity || null;
    let manifest = context.manifest || null;

    if (!validation && this.validator && context.registry) {
      const report = this.validator.validate(context.registry, context);
      validation = typeof report?.toJSON === 'function' ? report.toJSON() : report;
    }
    if (!parity && this.parity && this.serverGraph && this.clientGraph) {
      parity = this.parity.compare(
        this.serverGraph.compile(context),
        this.clientGraph.compile({ manifest: context.clientManifest }),
      );
    }
    if (!manifest && this.manifest) {
      manifest = context.requireManifest
        ? await this.manifest.verify({
            compareCurrent: true,
            context,
            signingKey: context.signingKey,
            requireSignature: context.requireSignature === true,
            required: true,
          })
        : { ok: true, issues: [], required: false };
    }

    validation ||= { ok: true, issues: [] };
    parity ||= { ok: true, issues: [] };
    manifest ||= { ok: true, issues: [] };

    const reports = [
      context.security,
      context.reliability,
      context.amplification,
      context.fragmentation,
      context.reassembly,
      context.environment,
      context.durability,
      context.backpressure,
      context.delivery,
    ].filter(Boolean);

    const issues = [
      ...(validation.issues || []),
      ...(parity.issues || []),
      ...(manifest.issues || []),
      ...reports.flatMap((report) => report.issues || []),
    ];

    const blockers = issues.filter(issueIsBlocking);
    const warnings = issues.filter((issue) => String(issue?.severity || '').toLowerCase() === 'warning');

    return {
      ok: validation.ok !== false
        && parity.ok !== false
        && manifest.ok !== false
        && blockers.length === 0,
      validation,
      parity,
      manifest,
      issues,
      blockers,
      warnings,
      evidence: {
        protocol: 'udp',
        transportPassive: true,
        socketCreationOwned: false,
        listenerOwned: false,
        generatedAt: new Date().toISOString(),
      },
    };
  }
}

export default UdpReleaseGate;
