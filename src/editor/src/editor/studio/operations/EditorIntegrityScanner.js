'use strict';

export class EditorIntegrityScanner {
  constructor(options = {}) { this.publications = options.publications; this.historyResolver = options.historyResolver || (() => null); }
  async scanPublications(options = {}) {
    const snapshots = await this.publications.repository.list({ ...options, limit: options.limit || 10_000 });
    const results = snapshots.map((snapshot) => ({ publicationId: snapshot.id, documentId: snapshot.documentId, ...this.publications.validator.integrity.verify(snapshot) }));
    return { ok: results.every((item) => item.ok), count: results.length, failures: results.filter((item) => !item.ok), results };
  }
  async scanHistory(documentId, options = {}) {
    const history = this.historyResolver?.();
    if (!history?.listRevisions) return { ok: false, unsupported: true, reason: 'history-repository-unavailable' };
    const revisions = await history.listRevisions(documentId, options);
    const failures = [];
    let previous = null;
    for (const revision of revisions) {
      if (previous && revision.previousDigest && revision.previousDigest !== previous.digest) failures.push({ version: revision.version, code: 'EDITOR_REVISION_CHAIN_MISMATCH' });
      previous = revision;
    }
    return { ok: failures.length === 0, documentId, count: revisions.length, failures };
  }
}
export default EditorIntegrityScanner;
