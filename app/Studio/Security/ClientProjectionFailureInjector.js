'use strict';

export class ClientProjectionFailureInjector {
  inject(projection, mode = 'reviewer-comments') {
    const clone = structuredClone(projection);
    if (mode === 'reviewer-comments') {
      clone.engagement.reviewerComments = 'restricted';
    } else if (mode === 'cross-client') {
      clone.deliverables = [
        ...(clone.deliverables || []),
        { id: 'foreign', clientOrganizationId: 'another-client', title: 'Foreign record' },
      ];
    } else if (mode === 'credential') {
      clone.metadata = { credentialToken: 'restricted' };
    } else {
      clone.internalNotes = 'restricted';
    }
    return clone;
  }
}

export default ClientProjectionFailureInjector;
