'use strict';

import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { precompileViews } from '../../manifest/precompile.js';
import { ViewManifest } from '../../manifest/ViewManifest.js';
import { UniversalSourceAnalyzer } from '../compiler/UniversalSourceAnalyzer.js';
import { createUniversalViewDescriptor } from '../UniversalViewDescriptor.js';
import { UniversalViewManifest } from './UniversalViewManifest.js';
import {
  UNIVERSAL_VIEW_MANIFEST_SCHEMA_VERSION,
  UNIVERSAL_VIEW_MANIFEST_VERSION,
  UNIVERSAL_VIEW_PROTOCOL_VERSION,
  UNIVERSAL_VIEW_VERSION,
} from '../constants.js';
import { atomicWrite, relativePosix, sha256, stableStringify } from '../support/safe.js';

function publicModuleUrl(viewName, options = {}) {
  const base = String(options.moduleBase || '/__rnv__/views/').replace(/\/*$/, '/');
  return `${base}${encodeURIComponent(String(viewName))}.rnv.js`;
}

export async function precompileUniversalViews(options = {}) {
  const root = path.resolve(options.root || 'resources/views');
  const outDir = path.resolve(options.outDir || 'storage/framework/views');
  const standardManifestPath = path.resolve(options.viewManifestPath || path.join(outDir, 'manifest.json'));
  const universalManifestPath = path.resolve(options.manifestPath || path.join(outDir, 'universal-manifest.json'));
  const buildId = String(options.buildId || `${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`);

  const standard = options.skipViewPrecompile === true
    ? { manifestPath: standardManifestPath, buildId }
    : await precompileViews({
        ...options,
        root,
        outDir,
        manifestPath: standardManifestPath,
        buildId,
        targets: options.targets || ['ssr', 'dom'],
        hydrate: options.hydrate !== false,
      });

  const viewManifest = await ViewManifest.fromFile(standard.manifestPath, {
    root,
    verification: {
      verifyIntegrity: true,
      verifyBytes: true,
      strictCompatibility: true,
      allowV1: false,
      enforceRoot: true,
      allowedRoots: [standard.generationDir || outDir],
    },
  });
  const viewVerification = await viewManifest.verify({ throwOnError: true });

  const analyzerView = options.view || {
    resolver: {
      async resolve(viewName) {
        const relative = String(viewName).replace(/\./g, '/');
        return path.resolve(root, relative.endsWith('.rnv') ? relative : `${relative}.rnv`);
      },
    },
  };
  const analyzer = options.analyzer || new UniversalSourceAnalyzer({ view: analyzerView, maxSourceBytes: options.maxSourceBytes });
  const views = Object.create(null);

  for (const [viewName, record] of Object.entries(viewManifest.views)) {
    options.signal?.throwIfAborted?.();
    const analysis = await analyzer.analyze(viewName, options);
    const domKey = Object.keys(record.artifacts || {}).find((key) => key.includes(':dom:'));
    const ssrKey = Object.keys(record.artifacts || {}).find((key) => key.includes(':ssr:'));
    const dom = domKey ? record.artifacts[domKey] : null;
    const ssr = ssrKey ? record.artifacts[ssrKey] : null;
    const descriptor = createUniversalViewDescriptor({
      id: `view:${sha256(`${buildId}:${viewName}`).slice(0, 20)}`,
      view: viewName,
      buildId,
      sourceHash: analysis.sourceHash,
      hydration: { enabled: options.hydrate !== false, strategy: 'load' },
      artifacts: {
        dom: dom ? {
          module: publicModuleUrl(viewName, options),
          sha256: dom.hash,
          bytes: dom.bytes,
        } : null,
        ssr: ssr ? {
          path: ssr.path,
          sha256: ssr.hash,
          bytes: ssr.bytes,
        } : null,
      },
      capabilities: analysis.capabilities,
      publicState: { keys: analysis.publicStateKeys },
      islands: analysis.islands,
      companions: analysis.companions,
      resources: analysis.resources,
      metadata: {
        source: relativePosix(root, analysis.file),
        sourceBytes: analysis.sourceBytes,
        warnings: analysis.warnings,
        compiler: record.artifacts ? { dom: domKey || null, ssr: ssrKey || null } : null,
      },
    }, { allowCustom: options.allowCustomCapabilities === true });
    views[viewName] = descriptor.toJSON();
  }

  const manifest = {
    schemaVersion: UNIVERSAL_VIEW_MANIFEST_SCHEMA_VERSION,
    version: UNIVERSAL_VIEW_MANIFEST_VERSION,
    protocolVersion: UNIVERSAL_VIEW_PROTOCOL_VERSION,
    runtimeVersion: UNIVERSAL_VIEW_VERSION,
    createdAt: new Date().toISOString(),
    buildId,
    viewManifest: {
      path: relativePosix(path.dirname(universalManifestPath), standard.manifestPath),
      sha256: sha256(await readFile(standard.manifestPath)),
      buildId: viewManifest.buildId,
      views: Object.keys(viewManifest.views).length,
    },
    browser: {
      entry: options.browserEntry || '#universal-view',
      boot: options.browserBoot || '#universal-view/boot',
      importMap: options.importMapHash || null,
      moduleBase: options.moduleBase || '/__rnv__/views/',
    },
    views,
  };
  manifest.integrity = { algorithm: 'sha256', sha256: sha256(stableStringify(manifest)) };
  await atomicWrite(universalManifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  const universal = await UniversalViewManifest.fromFile(universalManifestPath, {
    verifyIntegrity: true,
    verifyArtifacts: false,
    enforceRoot: true,
  });
  const verification = await universal.verify({ throwOnError: true });
  return {
    buildId,
    root,
    outDir,
    viewManifestPath: standard.manifestPath,
    universalManifestPath,
    viewManifest: viewManifest.snapshot(),
    universalManifest: universal.snapshot(),
    viewVerification,
    verification,
  };
}

export default precompileUniversalViews;
