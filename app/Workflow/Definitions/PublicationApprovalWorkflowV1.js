'use strict';

import WorkflowDefinition from '../Contracts/WorkflowDefinition.js';

export const PUBLICATION_APPROVAL_WORKFLOW_V1 =
  new WorkflowDefinition({
    id: 'publication-approval',
    version: '1.0.0',
    domain: 'publications',
    title: 'First Principle Lab Publication Approval',
    initialState: 'DRAFT',

    states: {
      DRAFT: {
        label: 'Draft',
        publicStatus: 'Draft',
        tone: 'neutral',
      },
      SUBMITTED: {
        label: 'Submitted',
        publicStatus: 'Under review',
        tone: 'info',
      },
      INITIAL_REVIEW: {
        label: 'Initial review',
        publicStatus: 'Under review',
        tone: 'info',
      },
      TECHNICAL_REVIEW: {
        label: 'Technical review',
        publicStatus: 'Under review',
        tone: 'info',
      },
      EVIDENCE_REVIEW: {
        label: 'Evidence review',
        publicStatus: 'Under review',
        tone: 'info',
      },
      CONFIDENTIALITY_REVIEW: {
        label: 'Confidentiality review',
        publicStatus: 'Under review',
        tone: 'warning',
      },
      EDITORIAL_REVIEW: {
        label: 'Editorial review',
        publicStatus: 'Under review',
        tone: 'info',
      },
      APPROVAL_PENDING: {
        label: 'Approval pending',
        publicStatus: 'Under review',
        tone: 'warning',
      },
      APPROVED: {
        label: 'Approved',
        publicStatus: 'Approved',
        tone: 'success',
      },
      PUBLISHED: {
        label: 'Published',
        publicStatus: 'Published',
        tone: 'success',
      },
      AUTHOR_REVISION: {
        label: 'Author revision',
        publicStatus: 'Revision requested',
        tone: 'warning',
      },
      DRAFT_REVISION: {
        label: 'Draft revision',
        publicStatus: 'Published',
        tone: 'neutral',
      },
      DEFERRED: {
        label: 'Deferred',
        publicStatus: 'Deferred',
        tone: 'neutral',
      },
      REJECTED: {
        label: 'Rejected',
        publicStatus: 'Not published',
        tone: 'danger',
        terminal: true,
      },
      SUPERSEDED: {
        label: 'Superseded',
        publicStatus: 'Superseded',
        tone: 'neutral',
        terminal: true,
      },
      ARCHIVED: {
        label: 'Archived',
        publicStatus: 'Archived',
        tone: 'neutral',
        terminal: true,
      },
    },

    transitions: {
      submit: {
        label: 'Submit for review',
        from: ['DRAFT', 'AUTHOR_REVISION'],
        to: 'SUBMITTED',
        roles: ['publication.author'],
        permission: 'publication.submit',
        requirements: [
          'subject.exists',
          'subject.revision.current',
        ],
        task: {
          role: 'publication.initial_reviewer',
          label: 'Initial publication review',
        },
      },

      accept_for_review: {
        label: 'Accept for review',
        from: ['SUBMITTED'],
        to: 'INITIAL_REVIEW',
        roles: ['publication.initial_reviewer'],
        permission: 'publication.review.initial',
        task: {
          role: 'publication.initial_reviewer',
          label: 'Complete initial review',
        },
      },

      approve_initial: {
        label: 'Approve initial review',
        from: ['INITIAL_REVIEW'],
        to: 'TECHNICAL_REVIEW',
        roles: ['publication.initial_reviewer'],
        permission: 'publication.review.initial',
        requirements: ['subject.evidence.present'],
        effect: { review: 'initial' },
        task: {
          role: 'publication.technical_reviewer',
          label: 'Complete technical review',
        },
      },

      approve_technical: {
        label: 'Approve technical review',
        from: ['TECHNICAL_REVIEW'],
        to: 'EVIDENCE_REVIEW',
        roles: ['publication.technical_reviewer'],
        permission: 'publication.review.technical',
        requirements: ['reviews.initial.approved'],
        effect: { review: 'technical' },
        task: {
          role: 'publication.evidence_reviewer',
          label: 'Complete evidence review',
        },
      },

      approve_evidence: {
        label: 'Approve evidence review',
        from: ['EVIDENCE_REVIEW'],
        to: 'CONFIDENTIALITY_REVIEW',
        roles: ['publication.evidence_reviewer'],
        permission: 'publication.review.evidence',
        requirements: [
          'reviews.technical.approved',
          'subject.evidence.present',
        ],
        effect: { review: 'evidence' },
        task: {
          role: 'publication.confidentiality_reviewer',
          label: 'Review public disclosure',
        },
      },

      approve_confidentiality: {
        label: 'Approve public disclosure',
        from: ['CONFIDENTIALITY_REVIEW'],
        to: 'EDITORIAL_REVIEW',
        roles: ['publication.confidentiality_reviewer'],
        permission: 'publication.review.confidentiality',
        requirements: ['reviews.evidence.approved'],
        effect: {
          review: 'confidentiality',
          decision: 'public-disclosure',
        },
        task: {
          role: 'publication.editor',
          label: 'Complete editorial review',
        },
      },

      approve_editorial: {
        label: 'Approve editorial review',
        from: ['EDITORIAL_REVIEW'],
        to: 'APPROVAL_PENDING',
        roles: ['publication.editor'],
        permission: 'publication.review.editorial',
        requirements: [
          'reviews.confidentiality.approved',
          'decision.public-disclosure.approved',
        ],
        effect: { review: 'editorial' },
        task: {
          role: 'publication.approver',
          label: 'Approve publication revision',
        },
      },

      approve_publication: {
        label: 'Approve publication',
        from: ['APPROVAL_PENDING'],
        to: 'APPROVED',
        roles: ['publication.approver'],
        permission: 'publication.approve',
        requirements: [
          'reviews.editorial.approved',
          'decision.public-disclosure.approved',
        ],
        effect: { approval: 'publication' },
        task: {
          role: 'publication.publisher',
          label: 'Publish approved revision',
        },
        reasonRequired: true,
      },

      publish: {
        label: 'Publish approved revision',
        from: ['APPROVED'],
        to: 'PUBLISHED',
        roles: ['publication.publisher'],
        permission: 'publication.publish',
        requirements: [
          'reviews.all.approved',
          'decision.public-disclosure.approved',
          'approval.publication.approved',
          'subject.revision.current',
        ],
        effect: { projection: 'public-publication' },
        reasonRequired: true,
      },

      request_changes: {
        label: 'Request author changes',
        from: [
          'INITIAL_REVIEW',
          'TECHNICAL_REVIEW',
          'EVIDENCE_REVIEW',
          'CONFIDENTIALITY_REVIEW',
          'EDITORIAL_REVIEW',
          'APPROVAL_PENDING',
        ],
        to: 'AUTHOR_REVISION',
        roles: [
          'workflow.administrator',
          'publication.initial_reviewer',
          'publication.technical_reviewer',
          'publication.evidence_reviewer',
          'publication.confidentiality_reviewer',
          'publication.editor',
          'publication.approver',
        ],
        permission: 'publication.request_changes',
        reasonRequired: true,
        task: {
          role: 'publication.author',
          label: 'Revise publication candidate',
        },
      },

      defer: {
        label: 'Defer',
        from: ['SUBMITTED', 'INITIAL_REVIEW'],
        to: 'DEFERRED',
        roles: ['publication.initial_reviewer'],
        permission: 'publication.defer',
        reasonRequired: true,
      },

      reject: {
        label: 'Reject',
        from: [
          'SUBMITTED',
          'INITIAL_REVIEW',
          'APPROVAL_PENDING',
        ],
        to: 'REJECTED',
        roles: [
          'publication.initial_reviewer',
          'publication.approver',
        ],
        permission: 'publication.reject',
        reasonRequired: true,
        destructive: true,
      },

      begin_revision: {
        label: 'Begin a new revision',
        from: ['PUBLISHED'],
        to: 'DRAFT_REVISION',
        roles: ['publication.author'],
        permission: 'publication.revise',
      },

      supersede: {
        label: 'Supersede',
        from: ['PUBLISHED'],
        to: 'SUPERSEDED',
        roles: ['publication.approver'],
        permission: 'publication.supersede',
        reasonRequired: true,
        destructive: true,
      },

      archive: {
        label: 'Archive',
        from: [
          'PUBLISHED',
          'SUPERSEDED',
          'REJECTED',
          'DEFERRED',
        ],
        to: 'ARCHIVED',
        roles: ['workflow.administrator'],
        permission: 'publication.archive',
        reasonRequired: true,
        destructive: true,
      },
    },

    visibility: {
      DRAFT: 'private',
      SUBMITTED: 'internal',
      INITIAL_REVIEW: 'internal',
      TECHNICAL_REVIEW: 'internal',
      EVIDENCE_REVIEW: 'internal',
      CONFIDENTIALITY_REVIEW: 'restricted',
      EDITORIAL_REVIEW: 'internal',
      APPROVAL_PENDING: 'internal',
      APPROVED: 'internal',
      PUBLISHED: 'public',
      AUTHOR_REVISION: 'private',
      DRAFT_REVISION: 'private',
      DEFERRED: 'internal',
      REJECTED: 'internal',
      SUPERSEDED: 'public',
      ARCHIVED: 'archived',
    },

    metadata: {
      owner: 'First Principle Lab',
      workflowClass: 'publication',
      effectiveDate: null,
    },
  });

export default PUBLICATION_APPROVAL_WORKFLOW_V1;
