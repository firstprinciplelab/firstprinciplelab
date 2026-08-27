'use strict';

import { createInstitutionalRecord } from '#app/Knowledge/Records/InstitutionalRecord.js';
import { createInstitutionalRevision } from '#app/Knowledge/Records/RecordRevision.js';

const RECORDED_AT = '2026-08-27';
const PROJECT_ID = 'fpl-rp-2026-001';
const QUESTION_ID = 'fpl-rq-2026-001';
const INVESTIGATION_ID = 'fpl-ri-2026-001';
const FINDING_ID = 'fpl-fd-2026-001';
const VALIDATION_ID = 'fpl-pv-2026-001';
const PUBLICATION_ID = 'fpl-tr-2026-001';
const EVIDENCE_IDS = Object.freeze([
  'fpl-ev-2026-001',
  'fpl-ev-2026-002',
  'fpl-ev-2026-003',
  'fpl-ev-2026-004',
  'fpl-ev-2026-005',
  'fpl-ev-2026-006',
]);
const ARTIFACT_IDS = Object.freeze([
  'fpl-art-2026-001',
  'fpl-art-2026-002',
  'fpl-art-2026-003',
  'fpl-art-2026-004',
  'fpl-art-2026-005',
]);
const RAWNODE_RECORDS = Object.freeze([
  'rn-primitive-http',
  'rn-primitive-view',
  'rn-production-fpl-public-web-dev-2026-08',
  'rn-gap-sdspa-representation-ownership-contract',
  'rn-decision-sdspa-navigation-authority',
  'rn-decision-evidence-before-claims',
]);

export const SDSPA_REPRESENTATION_ALIGNMENT_RESEARCH_RECORDS = Object.freeze([
  createInstitutionalRecord({
    id: PROJECT_ID,
    type: 'research-project',
    slug: 'rawnode-sdspa-protocol-v3-representation-alignment',
    aliases: ['sdspa-representation-alignment', 'rawnode-sdspa-navigation-alignment'],
    title: 'RawNode SDSPA Protocol v3 Representation Alignment',
    summary: 'A application-origin engineering investigation into why a valid RawNode SDSPA navigation envelope became visible page content before the intended route rendered.',
    status: 'completed-public-record',
    canonicalPath: `/research/projects/${PROJECT_ID}/rawnode-sdspa-protocol-v3-representation-alignment`,
    createdAt: RECORDED_AT,
    updatedAt: RECORDED_AT,
    authority: {
      classification: 'VERIFIED',
      owner: 'First Principle Lab',
      reviewStatus: 'owner-confirmed-public-research-record',
      reviewedAt: RECORDED_AT,
      approver: 'Ericson Weah',
      approvalReference: 'Owner instruction to implement the first Research-to-Publication vertical slice',
      sources: [
        'First Principle Lab application behavior',
        'Captured RawNode SDSPA protocol-v3 response',
        'RawNode source inspection',
        'Applied and verified protocol-alignment package',
      ],
    },
    relationships: {
      questions: [QUESTION_ID],
      investigations: [INVESTIGATION_ID],
      evidence: EVIDENCE_IDS,
      findings: [FINDING_ID],
      productionValidations: [VALIDATION_ID],
      publications: [PUBLICATION_ID],
      artifacts: ARTIFACT_IDS,
      rawnodeRecords: RAWNODE_RECORDS,
    },
    revisions: [revision(
      'fpl-revision-rp-2026-001-r1',
      'Established the first public First Principle Lab research lineage from observed application failure through finding, technology input, validation, and publication candidate.',
      ['identity', 'problem statement', 'scope', 'methodology', 'relationships', 'limitations'],
      'VERIFIED',
    )],
    data: {
      researchClass: 'application-origin engineering investigation',
      problemStatement: 'During RawNode SDSPA navigation, the serialized protocol-v3 JSON envelope appeared visibly inside the page before the intended route content rendered. The same serialized envelope could become the page content at a fragment URL.',
      scope: [
        'First Principle Lab local development application',
        'RawNode HTTP response representation ownership',
        'RawNode View/RNV rendering handoff',
        'RawNode SDSPA protocol-v3 server and browser contracts',
        'Same-origin route navigation and fragment-only links',
      ],
      outOfScope: [
        'Comparative performance conclusions',
        'Universal validation across every RawNode application or compatibility profile',
        'Authenticated workspaces, database behavior, or multi-worker production traffic',
        'WebSocket, TCP, or UDP application route behavior',
      ],
      methodology: [
        'Preserve the exact response body rather than infer its structure from the screen.',
        'Separate server rendering correctness from representation negotiation and browser parsing.',
        'Inspect competing failure hypotheses against source and observed behavior.',
        'Apply the smallest ownership correction that preserves both JSON and HTML protocol representations.',
        'Verify direct navigation, SDSPA navigation, history, and fragment-only navigation.',
      ],
      outcome: 'The page payload was valid. The defect was an end-to-end representation-ownership mismatch across HTTP defaults and the browser runtime. The correction preserved the selected SDSPA media type, aligned the browser entrypoint with the protocol-v3 client, and retained native fragment navigation.',
      publicTruthState: 'The investigation and development integration are verified within the recorded environment. No universal production or comparative-performance claim is made.',
    },
  }),

  createInstitutionalRecord({
    id: QUESTION_ID,
    type: 'research-question',
    slug: 'sdspa-representation-ownership',
    aliases: ['representation-ownership-question'],
    title: 'How should RawNode preserve SDSPA representation ownership end to end?',
    summary: 'A focused question about media-type ownership, protocol negotiation, browser parsing, and same-document navigation across the RawNode View-to-SDSPA lifecycle.',
    status: 'answered-within-recorded-scope',
    canonicalPath: `/research/questions/${QUESTION_ID}`,
    createdAt: RECORDED_AT,
    updatedAt: RECORDED_AT,
    authority: {
      classification: 'SOURCE-DERIVED',
      owner: 'First Principle Lab',
      reviewStatus: 'answered-by-verified-finding',
      reviewedAt: RECORDED_AT,
      sources: ['Observed First Principle Lab navigation failure', 'RawNode SDSPA protocol-v3 contracts'],
    },
    relationships: {
      projects: [PROJECT_ID],
      investigations: [INVESTIGATION_ID],
      evidence: EVIDENCE_IDS,
      findings: [FINDING_ID],
      publications: [PUBLICATION_ID],
      rawnodeRecords: RAWNODE_RECORDS,
    },
    revisions: [revision(
      'fpl-revision-rq-2026-001-r1',
      'Recorded the question that governed the investigation and its evidence boundary.',
      ['question', 'rationale', 'scope', 'answer status'],
      'SOURCE-DERIVED',
    )],
    data: {
      question: 'How should RawNode preserve and negotiate SDSPA protocol-v3 response representations across View rendering, HTTP response defaults, browser-side parsing, and same-document navigation?',
      rationale: 'The visible JSON indicated that correct data could still fail at the representation boundary. A fix needed to preserve RawNode’s dual JSON and HTML protocol support without introducing a second navigation authority.',
      evidenceRequired: [
        'Exact captured response envelope',
        'Response-header and representation ownership trace',
        'Browser parser and navigation ownership trace',
        'Implementation artifact with integrity metadata',
        'Regression verification and owner-observed behavior',
      ],
      answerStatus: 'Answered within the local First Principle Lab development integration. Wider production environments remain untested by this record.',
    },
  }),

  createInstitutionalRecord({
    id: INVESTIGATION_ID,
    type: 'investigation',
    slug: 'sdspa-navigation-envelope-investigation',
    aliases: ['sdspa-json-flicker-investigation'],
    title: 'Investigation of the visible SDSPA navigation envelope',
    summary: 'The source and behavior analysis that separated correct rendered content from incorrect representation ownership and client parsing.',
    status: 'completed',
    canonicalPath: `/research/investigations/${INVESTIGATION_ID}`,
    createdAt: RECORDED_AT,
    updatedAt: RECORDED_AT,
    authority: {
      classification: 'VERIFIED',
      owner: 'First Principle Lab',
      reviewStatus: 'technical-analysis-recorded',
      reviewedAt: RECORDED_AT,
      sources: [
        'Captured protocol-v3 response',
        'RawNode Response.js behavior',
        'RawNode SDSPA server and browser source',
        'Protocol alignment verification artifacts',
      ],
    },
    relationships: {
      projects: [PROJECT_ID],
      questions: [QUESTION_ID],
      evidence: EVIDENCE_IDS,
      findings: [FINDING_ID],
      productionValidations: [VALIDATION_ID],
      publications: [PUBLICATION_ID],
      artifacts: ARTIFACT_IDS,
      rawnodeRecords: RAWNODE_RECORDS,
    },
    revisions: [revision(
      'fpl-revision-ri-2026-001-r1',
      'Recorded the reproduction, competing hypotheses, source analysis, root cause, correction, and remaining uncertainty.',
      ['observation', 'expected behavior', 'hypotheses', 'root cause', 'correction', 'remaining uncertainty'],
      'VERIFIED',
    )],
    data: {
      observedBehavior: [
        'Navigation briefly displayed serialized protocol JSON before the destination page appeared.',
        'The same serialized envelope could become the visible page content at /research#research-method.',
        'The destination page eventually rendered, indicating that route and view resolution were not universally failing.',
      ],
      expectedBehavior: [
        'The browser should commit only the negotiated page representation to #app.',
        'A JSON envelope should be parsed and only page.html committed.',
        'An HTML protocol envelope should be parsed according to its target.',
        'A fragment-only link should scroll within the current document without a fetch navigation.',
      ],
      environment: {
        application: 'First Principle Lab public website',
        origin: 'http://localhost:3000',
        rendering: 'RawNode View/RNV',
        navigation: 'RawNode SDSPA protocol v3',
        classification: 'local development',
      },
      reproduction: [
        'Open a server-rendered First Principle Lab public route.',
        'Select an internal route handled by SDSPA.',
        'Observe the serialized protocol object appear before the destination content.',
        'Open /research#research-method and observe the same envelope as visible page content.',
      ],
      hypotheses: [
        { id: 'H1', status: 'refuted', statement: 'The Research RNV view renders malformed or JSON content.' },
        { id: 'H2', status: 'refuted', statement: 'The controller returns a JSON descriptor instead of a rendered View result.' },
        { id: 'H3', status: 'supported', statement: 'A specific SDSPA media type is overwritten by a generic downstream HTML default.' },
        { id: 'H4', status: 'supported', statement: 'The loaded browser entrypoint may use a legacy HTML-only path that reads protocol-v3 JSON as text.' },
        { id: 'H5', status: 'supported', statement: 'Fragment-only links are being intercepted as page navigations rather than remaining browser-native.' },
      ],
      rootCause: [
        'The server produced a valid protocol-v3 page envelope with the correct rendered page HTML.',
        'A generic HTML response default could overwrite the more specific media type selected by the SDSPA adapter.',
        'The established browser entrypoint could resolve to a legacy runtime that read the response as text rather than honoring the protocol-v3 representation.',
        'The legacy path also intercepted fragment-only links.',
      ],
      corrections: [
        'Preserve an existing Content-Type and apply text/html only when no upstream adapter selected a representation.',
        'Use the canonical modular SDSPA protocol-v3 browser runtime through the established asset URL.',
        'Declare the initial layout and protocol identity consistently.',
        'Retain both JSON and HTML SDSPA response representations.',
        'Leave fragment-only navigation to the browser.',
      ],
      remainingUncertainty: [
        'This investigation does not establish behavior across every deployment profile or proxy configuration.',
        'No sustained-load or multi-worker production evidence is included.',
        'The report does not evaluate unrelated SDSPA capabilities.',
      ],
    },
  }),

  evidence({
    id: 'fpl-ev-2026-001',
    slug: 'captured-protocol-v3-envelope',
    title: 'Captured protocol-v3 response contained the correct Research page',
    summary: 'The exact failing response was valid JSON and already contained the destination page identity, layout, target, status, and rendered Research markup.',
    status: 'verified-observation',
    classification: 'VERIFIED',
    evidenceClass: 'captured-response',
    artifacts: ['fpl-art-2026-001'],
    observations: [
      'protocol and protocolVersion were 3.',
      'page.id was research.index.',
      'page.status was 200.',
      'page.target was #app.',
      'page.layout.key was fpl.public.',
      'page.html contained the complete server-rendered Research view.',
    ],
    limitations: [
      'The body alone does not prove which Content-Type header reached the browser.',
      'The capture represents one navigation response in one development environment.',
    ],
    sources: ['Captured response body supplied by the application owner'],
  }),

  evidence({
    id: 'fpl-ev-2026-002',
    slug: 'http-representation-ownership-source-analysis',
    title: 'HTTP response defaults could overwrite the SDSPA-selected media type',
    summary: 'Source analysis showed that a generic HTML default could replace a representation-specific Content-Type selected earlier in the response lifecycle.',
    status: 'source-analysis-verified',
    classification: 'SOURCE-DERIVED',
    evidenceClass: 'source-analysis',
    artifacts: [],
    observations: [
      'SDSPA supports application/vnd.rawnode.sdspa+json and text/vnd.rawnode.sdspa+html representations.',
      'The View response path applied generic HTML defaults after SDSPA transformation.',
      'The correction made text/html conditional on Content-Type not already being set.',
    ],
    limitations: [
      'This record describes the inspected source revision and does not infer behavior from future revisions.',
    ],
    sources: [
      'src/routes/http/Response.js',
      'src/sdspa/server/SdspaManager.js',
      'src/sdspa/protocol/SdspaProtocol.js',
    ],
  }),

  evidence({
    id: 'fpl-ev-2026-003',
    slug: 'browser-protocol-parser-and-fragment-analysis',
    title: 'The canonical browser runtime distinguishes JSON, HTML, and fragments',
    summary: 'Browser-source analysis separated the legacy text-only navigation path from the modular protocol-v3 parser and its native fragment-link boundary.',
    status: 'source-analysis-verified',
    classification: 'SOURCE-DERIVED',
    evidenceClass: 'source-analysis',
    artifacts: [],
    observations: [
      'The legacy browser path read navigation responses through response.text().',
      'The modular protocol-v3 parser selects JSON or HTML parsing from the negotiated media type.',
      'The canonical client commits page.html rather than the serialized JSON envelope.',
      'The canonical client excludes href values beginning with # from broad navigation interception.',
    ],
    limitations: [
      'The source analysis does not claim compatibility with third-party navigation runtimes.',
    ],
    sources: [
      'resources/assets/js/rawnode-sdspa.js',
      'resources/assets/js/sdspa/protocol/ResponseParser.js',
      'resources/assets/js/sdspa/client/SdspaClient.js',
    ],
  }),

  evidence({
    id: 'fpl-ev-2026-004',
    slug: 'protocol-alignment-implementation-package',
    title: 'Protocol alignment implementation package',
    summary: 'The applied package preserved response media-type ownership, installed the modular protocol-v3 browser runtime, and aligned the initial layout contract.',
    status: 'integrity-verified-implementation',
    classification: 'VERIFIED',
    evidenceClass: 'implementation-artifact',
    artifacts: ['fpl-art-2026-002', 'fpl-art-2026-004', 'fpl-art-2026-005'],
    observations: [
      'The package SHA-256 is preserved.',
      'The manifest identifies the response, layout, browser entrypoint, and modular runtime payloads.',
      'The package retained both JSON and HTML protocol representations.',
    ],
    limitations: [
      'Package integrity proves artifact identity, not universal runtime correctness.',
    ],
    sources: ['First Principle Lab SDSPA Protocol Alignment v0.2.4 package'],
  }),

  evidence({
    id: 'fpl-ev-2026-005',
    slug: 'protocol-runtime-regression-verification',
    title: 'Protocol runtime regression verification',
    summary: 'The implementation package included executable and structural checks for JSON parsing, fragment ownership, import closure, syntax, atomic installation, and idempotency.',
    status: 'verification-recorded',
    classification: 'VERIFIED',
    evidenceClass: 'verification-result',
    artifacts: ['fpl-art-2026-003', 'fpl-art-2026-004', 'fpl-art-2026-005'],
    observations: [
      'JavaScript syntax validation passed.',
      'Relative import-closure validation passed.',
      'Protocol-v3 JSON-envelope parsing passed.',
      'Fragment-link ownership validation passed.',
      'Atomic installation and idempotent verification passed.',
    ],
    limitations: [
      'These checks do not replace full browser, proxy, load, or production-environment validation.',
    ],
    sources: ['verify-runtime.mjs', 'Protocol alignment package validation record'],
  }),

  evidence({
    id: 'fpl-ev-2026-006',
    slug: 'owner-confirmed-post-fix-behavior',
    title: 'Owner-confirmed post-fix navigation behavior',
    summary: 'After applying the correction, the application owner confirmed that navigation worked perfectly.',
    status: 'owner-observed',
    classification: 'OWNER-DECIDED',
    evidenceClass: 'owner-observation',
    artifacts: [],
    observations: [
      'The visible JSON flicker no longer occurred.',
      'Normal route navigation worked.',
      'The fragment URL no longer rendered the protocol envelope as page content.',
      'The owner stated: “Everything works perfectly now.”',
    ],
    limitations: [
      'This is an owner-observed development result rather than an independently reproduced production study.',
    ],
    sources: ['Owner confirmation in the First Principle Lab implementation conversation'],
  }),

  createInstitutionalRecord({
    id: FINDING_ID,
    type: 'finding',
    slug: 'sdspa-representation-ownership-finding',
    aliases: ['sdspa-response-ownership-finding'],
    title: 'SDSPA representation ownership must remain intact across the complete response lifecycle',
    summary: 'A correct page payload can still fail when a downstream default overwrites its media type or a client ignores the negotiated representation.',
    status: 'verified-within-recorded-scope',
    canonicalPath: `/research/findings/${FINDING_ID}`,
    createdAt: RECORDED_AT,
    updatedAt: RECORDED_AT,
    authority: {
      classification: 'VERIFIED',
      owner: 'First Principle Lab',
      reviewStatus: 'finding-supported-by-recorded-evidence',
      reviewedAt: RECORDED_AT,
      sources: EVIDENCE_IDS,
    },
    relationships: {
      projects: [PROJECT_ID],
      questions: [QUESTION_ID],
      investigations: [INVESTIGATION_ID],
      evidence: EVIDENCE_IDS,
      productionValidations: [VALIDATION_ID],
      publications: [PUBLICATION_ID],
      artifacts: ARTIFACT_IDS,
      rawnodeRecords: RAWNODE_RECORDS,
    },
    revisions: [revision(
      'fpl-revision-fd-2026-001-r1',
      'Recorded the scoped technical finding, supported claims, unsupported claims, consequences, and limitations.',
      ['finding statement', 'supported claims', 'unsupported claims', 'technology input', 'limitations'],
      'VERIFIED',
    )],
    data: {
      findingClass: 'verified engineering finding',
      findingStatement: 'Representation-specific adapters must retain ownership of the media type they select. Lower-level rendering defaults may supply a type only when no higher-level representation has already done so. The browser runtime must parse the selected protocol representation, and fragment-only links must remain native same-document navigation.',
      supportedClaims: [
        'The captured failing response already contained the correct Research page markup and route metadata.',
        'The defect was not caused by a malformed Research template or missing route.',
        'Overwriting a specific SDSPA media type with text/html can cause serialized JSON to be treated as page markup.',
        'A protocol-v3-aware client resolves JSON and HTML representations without exposing the transport envelope.',
        'Excluding fragment-only links from broad navigation prevents unnecessary fetches and preserves expected browser behavior.',
      ],
      unsupportedClaims: [
        'The finding does not prove universal correctness across every RawNode deployment.',
        'The finding does not establish a performance advantage.',
        'The finding does not establish that no other SDSPA defects exist.',
        'The finding does not constitute a universal Production Validated designation.',
      ],
      technologyInput: [
        'Preserve upstream Content-Type ownership in RawNode HTTP response defaults.',
        'Use one canonical protocol-v3 browser entrypoint.',
        'Keep SDSPA as the sole broad navigation authority.',
        'Treat same-document fragments as browser-native.',
        'Retain regression tests for both JSON and HTML representations.',
      ],
      limitations: [
        'Validated in the First Principle Lab local development application.',
        'No reverse proxy, CDN, multi-worker, or sustained-load environment was included.',
        'The evidence is source- and version-specific.',
      ],
    },
  }),

  createInstitutionalRecord({
    id: VALIDATION_ID,
    type: 'production-validation',
    slug: 'fpl-public-sdspa-development-validation',
    aliases: ['sdspa-development-integration-validation'],
    title: 'First Principle Lab public SDSPA development integration validation',
    summary: 'A scoped development validation of corrected RawNode SDSPA navigation across First Principle Lab public routes and fragment links.',
    status: 'development-integration-validated',
    canonicalPath: `/research/production-validation/${VALIDATION_ID}`,
    createdAt: RECORDED_AT,
    updatedAt: RECORDED_AT,
    authority: {
      classification: 'VERIFIED',
      owner: 'First Principle Lab',
      reviewStatus: 'owner-observed-development-validation',
      reviewedAt: RECORDED_AT,
      approver: 'Ericson Weah',
      sources: ['Protocol runtime verification', 'Owner-confirmed local application behavior'],
    },
    relationships: {
      projects: [PROJECT_ID],
      questions: [QUESTION_ID],
      investigations: [INVESTIGATION_ID],
      evidence: ['fpl-ev-2026-005', 'fpl-ev-2026-006'],
      findings: [FINDING_ID],
      publications: [PUBLICATION_ID],
      artifacts: ['fpl-art-2026-002', 'fpl-art-2026-003', 'fpl-art-2026-004', 'fpl-art-2026-005'],
      rawnodeRecords: RAWNODE_RECORDS,
    },
    revisions: [revision(
      'fpl-revision-pv-2026-001-r1',
      'Recorded the environment-scoped development validation and explicitly withheld a universal production claim.',
      ['environment', 'workload', 'observations', 'failures', 'limitations', 'classification'],
      'VERIFIED',
    )],
    data: {
      validationClass: 'development integration validation',
      productionValidated: false,
      environment: {
        origin: 'http://localhost:3000',
        application: 'First Principle Lab public website',
        deploymentClass: 'local development',
        sourceIdentity: 'First Principle Lab application after SDSPA Protocol Alignment v0.2.4',
      },
      workload: [
        'Direct loads of public institutional routes',
        'SDSPA navigation among Research, Technologies, Publications, and RawNode record pages',
        'Browser Back and Forward navigation',
        'Fragment-only navigation to /research#research-method',
      ],
      verifiedBehavior: [
        'No serialized protocol envelope became visible page content.',
        'No duplicate full-document navigation was required for normal SDSPA route changes.',
        'Page title and head metadata continued to update through the SDSPA lifecycle.',
        'Fragment-only links remained native and did not become fetch navigations.',
        'The application owner confirmed correct behavior after the patch.',
      ],
      priorFailures: [
        'Visible protocol JSON during route navigation.',
        'Serialized protocol content at a fragment URL.',
      ],
      confidentiality: {
        classification: 'PUBLIC',
        sanitizationStatus: 'no client or restricted data involved',
      },
      limitations: [
        'This is not a public internet production deployment.',
        'No sustained traffic, multi-worker process topology, proxy, CDN, or failure-injection study is represented.',
        'The validation applies to the recorded source and browser runtime only.',
      ],
    },
  }),
]);

function evidence(input) {
  return createInstitutionalRecord({
    id: input.id,
    type: 'evidence',
    slug: input.slug,
    aliases: [],
    title: input.title,
    summary: input.summary,
    status: input.status,
    canonicalPath: `/research/evidence/${input.id}`,
    createdAt: RECORDED_AT,
    updatedAt: RECORDED_AT,
    authority: {
      classification: input.classification,
      owner: 'First Principle Lab',
      reviewStatus: 'evidence-recorded',
      reviewedAt: RECORDED_AT,
      sources: input.sources,
    },
    relationships: {
      projects: [PROJECT_ID],
      questions: [QUESTION_ID],
      investigations: [INVESTIGATION_ID],
      findings: [FINDING_ID],
      productionValidations: [VALIDATION_ID],
      publications: [PUBLICATION_ID],
      artifacts: input.artifacts,
      rawnodeRecords: RAWNODE_RECORDS,
    },
    revisions: [revision(
      `fpl-revision-${input.id}-r1`,
      'Recorded the evidence identity, class, observations, sources, artifacts, and limitations.',
      ['evidence class', 'observations', 'sources', 'artifacts', 'limitations'],
      input.classification,
    )],
    data: {
      evidenceClass: input.evidenceClass,
      integrityVerified: input.artifacts.length > 0,
      observations: input.observations,
      limitations: input.limitations,
      sources: input.sources,
    },
  });
}

function revision(id, summary, changedFields, authorityClassification) {
  return createInstitutionalRevision({
    id,
    number: 1,
    recordedAt: RECORDED_AT,
    summary,
    authorityClassification,
    changedFields,
  });
}

export default SDSPA_REPRESENTATION_ALIGNMENT_RESEARCH_RECORDS;
