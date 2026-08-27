'use strict';

import { createInstitutionalRecord } from '#app/Knowledge/Records/InstitutionalRecord.js';
import { createInstitutionalRevision } from '#app/Knowledge/Records/RecordRevision.js';

const RECORDED_AT = '2026-08-27';
const PUBLICATION_ID = 'fpl-tr-2026-001';

export const SDSPA_REPRESENTATION_ALIGNMENT_PUBLICATION = createInstitutionalRecord({
  id: PUBLICATION_ID,
  type: 'publication',
  slug: 'rawnode-sdspa-protocol-v3-representation-alignment',
  aliases: ['sdspa-protocol-v3-representation-alignment', 'fpl-tr-2026-001-r1'],
  title: 'RawNode SDSPA Protocol v3 Representation Alignment',
  summary: 'A source- and evidence-backed technical report on response ownership, protocol parsing, fragment navigation, and the regression contract established through the First Principle Lab public application.',
  status: 'publication-candidate',
  canonicalPath: `/publications/${PUBLICATION_ID}`,
  createdAt: RECORDED_AT,
  updatedAt: RECORDED_AT,
  authority: {
    classification: 'SOURCE-DERIVED',
    owner: 'First Principle Lab',
    reviewStatus: 'public-technical-report-candidate-owner-approval-pending',
    reviewedAt: RECORDED_AT,
    approver: null,
    approvalReference: null,
    sources: [
      'FPL-RP-2026-001 research lineage',
      'Captured SDSPA protocol-v3 navigation envelope',
      'RawNode source analysis',
      'SDSPA Protocol Alignment v0.2.4 implementation and verification artifacts',
    ],
    notes: [
      'The report is publicly readable as a candidate record.',
      'Publication approval and final publication date remain explicitly pending.',
    ],
  },
  relationships: {
    projects: ['fpl-rp-2026-001'],
    questions: ['fpl-rq-2026-001'],
    investigations: ['fpl-ri-2026-001'],
    evidence: [
      'fpl-ev-2026-001',
      'fpl-ev-2026-002',
      'fpl-ev-2026-003',
      'fpl-ev-2026-004',
      'fpl-ev-2026-005',
      'fpl-ev-2026-006',
    ],
    findings: ['fpl-fd-2026-001'],
    productionValidations: ['fpl-pv-2026-001'],
    artifacts: [
      'fpl-art-2026-001',
      'fpl-art-2026-002',
      'fpl-art-2026-003',
      'fpl-art-2026-004',
      'fpl-art-2026-005',
    ],
    rawnodeRecords: [
      'rn-primitive-http',
      'rn-primitive-view',
      'rn-production-fpl-public-web-dev-2026-08',
      'rn-gap-sdspa-representation-ownership-contract',
      'rn-decision-sdspa-navigation-authority',
      'rn-decision-evidence-before-claims',
    ],
  },
  revisions: [createInstitutionalRevision({
    id: 'fpl-revision-tr-2026-001-r1',
    number: 1,
    status: 'candidate-current',
    recordedAt: RECORDED_AT,
    summary: 'Established the initial public technical-report candidate from the verified Research-to-Technology lineage.',
    authorityClassification: 'SOURCE-DERIVED',
    changedFields: [
      'title',
      'abstract',
      'technical context',
      'reproduction',
      'root cause',
      'architecture decision',
      'implementation correction',
      'verification',
      'limitations',
      'citation metadata',
    ],
  })],
  data: {
    publicationType: 'Technical report',
    series: 'First Principle Lab Technical Reports',
    identifier: PUBLICATION_ID,
    version: 'Candidate revision 1',
    authors: [
      {
        name: 'Ericson Weah',
        role: 'Responsible institutional and technical authority',
        organization: 'First Principle Lab',
      },
    ],
    contributors: [
      {
        name: 'First Principle Lab Engineering',
        role: 'Investigation, implementation, and verification record',
      },
    ],
    publicationDate: null,
    recordedAt: RECORDED_AT,
    license: 'All rights reserved pending final publication approval',
    abstract: 'This report examines a RawNode SDSPA protocol-v3 navigation failure in which a valid serialized navigation envelope became visible page content before the intended route rendered. The investigation preserved the exact response, separated server rendering from response negotiation and browser parsing, tested competing hypotheses, and traced the defect to representation ownership across the response lifecycle and to a legacy browser entrypoint that did not honor the protocol-v3 representation contract. The correction preserved upstream media-type ownership, aligned the established browser asset with the canonical modular protocol-v3 runtime, retained both JSON and HTML representations, and kept fragment-only navigation browser-native. Validation is limited to the recorded First Principle Lab local development integration; no universal production or comparative-performance claim is made.',
    keywords: [
      'RawNode',
      'SDSPA',
      'protocol v3',
      'content negotiation',
      'media type',
      'server rendering',
      'browser navigation',
      'fragment navigation',
      'regression contract',
    ],
    citation: {
      plain: 'Weah, Ericson. “RawNode SDSPA Protocol v3 Representation Alignment.” First Principle Lab Technical Reports, FPL-TR-2026-001, candidate revision 1, 2026.',
      bibtex: '@techreport{weah2026sdspa,\n  author = {Ericson Weah},\n  title = {RawNode SDSPA Protocol v3 Representation Alignment},\n  institution = {First Principle Lab},\n  number = {FPL-TR-2026-001},\n  year = {2026},\n  note = {Candidate revision 1}\n}',
      ris: 'TY  - RPRT\nAU  - Weah, Ericson\nTI  - RawNode SDSPA Protocol v3 Representation Alignment\nT2  - First Principle Lab Technical Reports\nM1  - FPL-TR-2026-001\nPY  - 2026\nN1  - Candidate revision 1\nER  -',
    },
    sections: [
      {
        id: 'context',
        label: '01',
        title: 'Technical context',
        paragraphs: [
          'First Principle Lab uses RawNode View/RNV for semantic server rendering and RawNode SDSPA protocol v3 for persistent-layout navigation. During route transitions, the transport may return either a JSON protocol envelope or an HTML protocol representation. Both are valid when the server and browser honor the same representation contract.',
          'The observed failure did not present as a missing route or an empty page. Instead, the serialized protocol object appeared visibly before the destination content, and the same object could become the page content at a fragment URL.',
        ],
      },
      {
        id: 'reproduction',
        label: '02',
        title: 'Observed failure and reproduction',
        paragraphs: [
          'The failure was reproduced by navigating among First Principle Lab public routes under SDSPA and by visiting the Research page with a same-document fragment. The preserved response body identified protocol version 3, the research.index page, the #app target, the fpl.public layout, status 200, and complete rendered Research markup inside page.html.',
          'This evidence refuted the hypothesis that the Research template itself emitted the visible JSON.',
        ],
      },
      {
        id: 'analysis',
        label: '03',
        title: 'Root-cause analysis',
        paragraphs: [
          'The investigation separated four responsibilities: View rendering, protocol representation selection, HTTP response defaults, and browser parsing. The page renderer had produced the expected HTML. The failure occurred after that point.',
          'A downstream HTML-default helper could overwrite the more specific Content-Type selected by the SDSPA response adapter. At the browser boundary, the established asset entrypoint could resolve to an older text-oriented navigation path rather than the modular protocol-v3 parser. That path also treated fragment-only links as page navigations.',
        ],
      },
      {
        id: 'decision',
        label: '04',
        title: 'Architecture decision',
        paragraphs: [
          'Representation-specific adapters retain ownership of the media type they select. Lower-level rendering defaults may supply text/html only when no higher-level component has already established Content-Type.',
          'RawNode SDSPA remains the sole broad navigation authority for the public application. Same-document fragments remain native browser behavior, and Reactive or Live must not introduce a second navigation runtime.',
        ],
      },
      {
        id: 'correction',
        label: '05',
        title: 'Implementation correction',
        paragraphs: [
          'The HTTP response default was made conditional rather than unconditional. The public SDSPA asset URL was retained but changed into a compatibility bridge to the canonical modular protocol-v3 runtime. The initial public document declared the layout and protocol identity expected by the incoming page descriptors.',
          'The correction intentionally preserved both application/vnd.rawnode.sdspa+json and text/vnd.rawnode.sdspa+html rather than forcing every navigation into one representation.',
        ],
      },
      {
        id: 'verification',
        label: '06',
        title: 'Verification and observed result',
        paragraphs: [
          'The implementation package preserved atomic installation, file-integrity verification, import-closure validation, JavaScript syntax checks, protocol-v3 JSON parsing checks, fragment-link ownership checks, and idempotent verification.',
          'After application, the First Principle Lab owner confirmed that navigation worked perfectly. The recorded development integration no longer displayed the serialized envelope, and fragment-only navigation no longer became a network page transition.',
        ],
      },
      {
        id: 'limitations',
        label: '07',
        title: 'Limitations',
        paragraphs: [
          'The evidence is scoped to the recorded source and the First Principle Lab local development environment. It does not establish universal behavior across proxies, CDNs, multi-worker deployments, every compatibility profile, or sustained production traffic.',
          'The report makes no comparative-performance claim and does not assign a universal Production Validated maturity label to RawNode SDSPA.',
        ],
      },
    ],
  },
});

export const SDSPA_REPRESENTATION_ALIGNMENT_PUBLICATIONS = Object.freeze([
  SDSPA_REPRESENTATION_ALIGNMENT_PUBLICATION,
]);

export default SDSPA_REPRESENTATION_ALIGNMENT_PUBLICATIONS;
