'use strict';

import { record, revision } from './RawNodeRecordTypes.js';

const RECORDED_AT = '2026-08-27';

export const RAWNODE_GOVERNANCE_DECISION_RECORDS = Object.freeze([
  governanceDecision({
    id: 'rn-decision-canonical-primitive-count',
    slug: 'canonical-primitive-count',
    title: 'Canonical RawNode primitive count follows the validated source catalogue',
    classification: 'VERIFIED',
    question: 'Which module count may the public RawNode experience publish?',
    context: 'Earlier owner discussion referenced 43 primitives, but required verification before publication. The current canonical catalogue validates 37 primitive identities across seven families.',
    decision: 'Publish 37 as the current canonical primitive count and keep wider platform systems outside that count unless the source authority changes.',
    alternatives: [
      'Continue publishing the unverified owner-discussion figure of 43.',
      'Count every source directory or platform subsystem as a primitive.',
      'Avoid publishing any count despite a validated canonical catalogue.',
    ],
    rationale: 'The source catalogue is deterministic, validates exact identities, and is the approved navigation and record authority for primitive modules.',
    evidence: ['config/docs/menus/primitives/catalog.js', 'RawNodePublicCatalogue validation'],
    consequences: [
      'Every primitive detail record derives from the 37-module catalogue.',
      'Routes, SDSPA, Security, Microservice, and studios remain wider systems rather than hidden additions to the count.',
      'A future count change must update source authority and public revision history together.',
    ],
    relationships: {
      capabilityGaps: ['rn-gap-primitive-maturity-ledger'],
    },
  }),
  governanceDecision({
    id: 'rn-decision-source-backed-public-records',
    slug: 'source-backed-public-records',
    title: 'RawNode public technology records are source-backed projections',
    classification: 'OWNER-DECIDED',
    question: 'Should public technology records be generic editable pages or typed projections from governed sources?',
    context: 'Primitive identity, releases, evidence, production validation, gaps, decisions, and revisions need stable relationships and must not drift into generic marketing content.',
    decision: 'Use typed, immutable source-backed records for the public RawNode experience. Future authoring workflows may persist drafts, but public projection remains explicit and approved.',
    alternatives: [
      'Model all technology content as generic posts.',
      'Hardcode independent pages without a shared record authority.',
      'Defer stable records until a full authenticated CMS exists.',
    ],
    rationale: 'A record graph preserves identity, authority, relationships, revision history, and evidence boundaries without requiring a database in the public request path.',
    evidence: ['First Principle Lab Digital Institutional Platform Charter', 'First Principle Lab public record requirements'],
    consequences: [
      'Public pages query one validated registry.',
      'Record creation requires schema and relationship validation.',
      'Future persistence must preserve these stable IDs and revision semantics.',
    ],
    relationships: {
      capabilityGaps: ['rn-gap-source-documentation-reconciliation'],
    },
  }),
  governanceDecision({
    id: 'rn-decision-evidence-before-claims',
    slug: 'evidence-before-claims',
    title: 'RawNode claims follow evidence and preserve limitations',
    classification: 'OWNER-DECIDED',
    question: 'What may the public technology experience claim when source exists but maturity or operational evidence is incomplete?',
    context: 'Source can prove architecture and implementation presence, but it cannot by itself establish universal stability, performance, security, compatibility, or production validation.',
    decision: 'Publish only scoped claims supported by the relevant evidence class and expose missing evidence as an explicit boundary.',
    alternatives: [
      'Treat implemented source as proof of enterprise readiness.',
      'Hide incomplete evidence until every module is fully reconciled.',
      'Publish benchmark numbers without raw outputs and methodology review.',
    ],
    rationale: 'The institutional methodology requires facts, measurements, inferences, plans, and unknowns to remain distinguishable.',
    evidence: ['First Principle Lab Institutional Constitution', 'RawNode Flagship Technology Strategy', 'Research, Technology, and Production Methodology'],
    consequences: [
      'Primitive maturity remains unclassified until evidence is approved.',
      'The 1.0.0 record remains a source candidate rather than an approved release.',
      'Benchmark harnesses are published separately from results.',
      'Pre-production integrations do not receive a Production Validated label.',
    ],
    relationships: {
      capabilityGaps: [
        'rn-gap-primitive-maturity-ledger',
        'rn-gap-release-lineage',
        'rn-gap-comparative-benchmark-report',
        'rn-gap-authoritative-production-validation',
      ],
    },
  }),
  governanceDecision({
    id: 'rn-decision-release-authority-gate',
    slug: 'release-authority-gate',
    title: 'Package metadata does not independently authorize a public release',
    classification: 'OWNER-DECIDED',
    question: 'Is package.json version 1.0.0 sufficient to publish an authoritative RawNode release?',
    context: 'The package manifest provides a version identity but not a frozen source revision, reconciled package scope, compatibility contract, migration guidance, evidence, rollback, or approval.',
    decision: 'Record 1.0.0 as a source candidate and withhold an authoritative release status until the complete release gate is satisfied.',
    alternatives: [
      'Treat package metadata as the complete release record.',
      'Suppress the version entirely.',
      'Infer release date and scope from filesystem timestamps.',
    ],
    rationale: 'Release authority must be reproducible, reviewable, and operationally meaningful.',
    evidence: ['package.json', 'First Principle Lab release-record requirements'],
    consequences: [
      'The release page can show the observed source candidate without implying publication approval.',
      'Future release records must identify source, scope, evidence, limitations, rollback, and authority.',
    ],
    relationships: {
      releases: ['rn-release-1.0.0-source-candidate'],
      capabilityGaps: ['rn-gap-release-lineage'],
    },
  }),
  governanceDecision({
    id: 'rn-decision-benchmark-publication-gate',
    slug: 'benchmark-publication-gate',
    title: 'Benchmark methodology and benchmark results remain separate records',
    classification: 'OWNER-DECIDED',
    question: 'May an available benchmark harness be represented as proof of comparative superiority?',
    context: 'The HTTP module includes a useful source benchmark harness, but public comparisons require equivalent implementations, frozen environments, raw outputs, repeated runs, variance, review, and limitations.',
    decision: 'Publish the harness as methodology evidence, publish planned application workloads as plans, and publish no performance conclusion until reviewed results exist.',
    alternatives: [
      'Publish remembered throughput numbers without the raw run record.',
      'Hide the benchmark harness until a full report exists.',
      'Use a toy route result as a complete-system conclusion.',
    ],
    rationale: 'Separating method, run, analysis, and finding prevents a number from outliving its environment and scope.',
    evidence: ['src/http/bench/native.js', 'RawNode comparative-engineering standard'],
    consequences: [
      'Benchmark pages expose resultStatus explicitly.',
      'No comparative number appears in the public record graph yet.',
      'Future runs can attach raw artifacts without rewriting the methodology record.',
    ],
    relationships: {
      benchmarks: ['rn-benchmark-http-native-harness-v1', 'rn-benchmark-fpl-public-ssr-plan-v1'],
      capabilityGaps: ['rn-gap-comparative-benchmark-report'],
    },
  }),
  governanceDecision({
    id: 'rn-decision-sdspa-navigation-authority',
    slug: 'sdspa-navigation-authority',
    title: 'RawNode SDSPA remains the sole broad navigation authority',
    classification: 'VERIFIED',
    question: 'Which runtime owns broad browser navigation for the First Principle Lab public application?',
    context: 'The public shell uses server-rendered RNV pages and protocol-v3 SDSPA transitions. Competing navigation ownership caused earlier representation and fragment-link defects.',
    decision: 'SDSPA owns broad navigation, history, response parsing, transactional DOM commits, and page lifecycle. Public-shell JavaScript owns presentation only; fragment-only links remain native browser behavior.',
    alternatives: [
      'Allow the public-shell script to implement a second fetch-navigation runtime.',
      'Use full document reloads for every internal link.',
      'Let Reactive or Live become broad navigation authorities.',
    ],
    rationale: 'One navigation owner prevents duplicated history, parsing, lifecycle, focus, and asset behavior.',
    evidence: ['RawNode SDSPA protocol-v3 runtime', 'First Principle Lab navigation verification'],
    consequences: [
      'Record routes inherit the existing stable SDSPA path without new client JavaScript.',
      'Fragment links do not generate network requests.',
      'Representation-specific Content-Type headers remain owned by the SDSPA response adapter.',
    ],
    relationships: {
      productionValidations: ['rn-production-fpl-public-web-dev-2026-08'],
      capabilityGaps: ['rn-gap-sdspa-representation-ownership-contract'],
    },
  }),
  governanceDecision({
    id: 'rn-decision-fpl-http-route-ownership',
    slug: 'fpl-http-route-ownership',
    title: 'The current First Principle Lab public surface owns HTTP routes only',
    classification: 'OWNER-DECIDED',
    question: 'Should the public institutional application compile WebSocket, TCP, and UDP application route graphs merely because RawNode supports them?',
    context: 'Stale chat-oriented WebSocket routes imported missing application middleware and prevented route boot from becoming ready.',
    decision: 'Keep RawNode protocol engines available, but declare application routes only for protocols backed by a concrete First Principle Lab requirement and complete operational ownership.',
    alternatives: [
      'Restore fake chat middleware to make the stale route file import.',
      'Compile empty or example protocol routes by default.',
      'Remove RawNode multiprotocol modules from the application.',
    ],
    rationale: 'Capability availability does not create application responsibility. Protocol routes require controllers, schemas, authorization, tests, observability, and operations together.',
    evidence: ['RawNode route-manager diagnostics', 'First Principle Lab route authority correction'],
    consequences: [
      'The public application remains HTTP-only today.',
      'WebSocket, TCP, UDP, and Unified remain available for future governed requirements.',
      'The absence of unused protocol routes is not classified as a RawNode platform defect.',
    ],
    relationships: {
      capabilityGaps: ['rn-gap-fpl-public-multiprotocol-routes'],
      productionValidations: ['rn-production-fpl-public-web-dev-2026-08'],
    },
  }),
]);

function governanceDecision(input) {
  return record({
    id: input.id,
    type: 'governance-decision',
    slug: input.slug,
    aliases: input.aliases || [],
    title: input.title,
    summary: input.decision,
    status: 'accepted',
    canonicalPath: `/technologies/rawnode/governance/${input.slug}`,
    createdAt: RECORDED_AT,
    updatedAt: RECORDED_AT,
    authority: {
      classification: input.classification,
      owner: 'First Principle Lab',
      reviewStatus: 'accepted-current',
      reviewedAt: RECORDED_AT,
      sources: input.evidence,
    },
    relationships: input.relationships || {},
    revisions: [revision({
      id: `rn-revision-decision-${input.slug}-r1`,
      number: 1,
      recordedAt: RECORDED_AT,
      summary: 'Recorded the initial accepted governance decision and its consequences.',
      authorityClassification: input.classification,
      changedFields: ['question', 'context', 'decision', 'alternatives', 'rationale', 'evidence', 'consequences'],
    })],
    data: {
      question: input.question,
      context: input.context,
      decision: input.decision,
      alternatives: input.alternatives,
      rationale: input.rationale,
      evidence: input.evidence,
      decisionMaker: 'Ericson Weah',
      reviewers: ['First Principle Lab implementation review'],
      decidedAt: RECORDED_AT,
      effectiveAt: RECORDED_AT,
      consequences: input.consequences,
      supersedes: null,
      supersededBy: null,
    },
  });
}

export default RAWNODE_GOVERNANCE_DECISION_RECORDS;
