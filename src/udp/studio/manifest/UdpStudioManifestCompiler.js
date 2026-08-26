'use strict';

import {
  deepFreeze,
  projectDiagnostic,
  sha256,
  stableStringify,
} from '../support/index.js';

function withoutVolatile(value) {
  if (!value || typeof value !== 'object') return value;
  const output = { ...value };
  delete output.bytes;
  delete output.fingerprint;
  delete output.buildId;
  return output;
}

function analyzerName(analyzer) {
  return analyzer?.constructor?.name || 'UdpAnalyzer';
}

export class UdpStudioManifestCompiler {
  constructor(options = {}) {
    this.registry = options.registry;
    this.contractCompiler = options.contractCompiler;
    this.clientManifestCompiler = options.clientManifestCompiler || options.clientCompiler;
    this.serverGraphCompiler = options.serverGraphCompiler || options.serverGraph;
    this.clientGraphCompiler = options.clientGraphCompiler || options.clientGraph;
    this.routeGraphCompiler = options.routeGraphCompiler || options.graphCompiler;
    this.sourceDiscovery = options.sourceDiscovery;
    this.analyzers = Array.isArray(options.analyzers) ? options.analyzers : [];
    this.maxBytes = Math.max(1_024, Number(options.maxBytes) || 16 * 1024 * 1024);
  }

  async compile(context = {}) {
    if (!this.registry || !this.contractCompiler || !this.clientManifestCompiler) {
      throw new TypeError('UDP Studio manifest compiler requires a registry, contract compiler, and client manifest compiler.');
    }

    const contracts = this.contractCompiler.compile();
    const serverGraph = this.serverGraphCompiler?.compile?.(context) || {
      schemaVersion: 2,
      protocol: 'udp',
      side: 'server',
      routes: contracts.operations || [],
    };
    const clientGraph = this.clientGraphCompiler?.compile?.(context) || {
      schemaVersion: 2,
      protocol: 'udp',
      side: 'client',
      routes: contracts.operations || [],
    };
    const clientManifest = this.clientManifestCompiler.compile({
      ...context,
      manifest: context.clientManifest,
    });
    const routeGraph = this.routeGraphCompiler?.compile?.(context) || {
      nodes: [],
      edges: [],
    };
    const sourceReport = this.sourceDiscovery
      ? await this.sourceDiscovery.discover()
      : { sources: [], issues: [] };

    const analyses = [];
    const issues = [...(sourceReport.issues || [])];
    for (const analyzer of this.analyzers) {
      try {
        const result = await analyzer.analyze(this.registry, {
          ...context,
          contracts,
          serverGraph,
          clientGraph,
          clientManifest,
          graph: routeGraph,
          sources: sourceReport,
        });
        const projected = projectDiagnostic(result);
        analyses.push({
          id: analyzerName(analyzer),
          result: projected,
        });
        issues.push(...(result?.issues || []));
      } catch (error) {
        issues.push({
          code: 'UDP_MANIFEST_ANALYZER_FAILED',
          severity: 'error',
          analyzer: analyzerName(analyzer),
          message: error?.message || String(error),
        });
      }
    }

    const body = {
      schemaVersion: 2,
      studioVersion: '1.0.0',
      protocol: 'udp',
      environment: String(
        context.environment
        || process.env.APP_ENV
        || process.env.NODE_ENV
        || 'development',
      ),
      profile: String(context.profile || 'enterprise'),
      generatedFrom: 'source-free-contract-graph',
      contracts: withoutVolatile(contracts),
      serverGraph: withoutVolatile(serverGraph),
      clientGraph: withoutVolatile(clientGraph),
      clientManifest: withoutVolatile(clientManifest),
      graph: withoutVolatile(routeGraph),
      sources: (sourceReport.sources || []).map((entry) => ({
        path: entry.path,
        kind: entry.kind,
        bytes: entry.bytes,
        checksum: entry.checksum,
      })),
      analyses,
      issues: projectDiagnostic(issues),
      lifecycle: {
        socketCreationOwned: false,
        bindOwned: false,
        connectOwned: false,
        listenerOwned: false,
        automaticTransportOwned: false,
        explicitBackgroundOwner: 'udp:studio:watch',
      },
    };

    const buildId = sha256(stableStringify(body));
    const manifest = { ...body, buildId };
    const bytes = Buffer.byteLength(stableStringify(manifest));
    if (bytes > this.maxBytes) {
      throw new RangeError(`UDP Studio manifest exceeds ${this.maxBytes} bytes.`);
    }

    return deepFreeze({ ...manifest, bytes });
  }
}

export default UdpStudioManifestCompiler;
