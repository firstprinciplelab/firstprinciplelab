'use strict';
import { action } from '#live';
import TenantLiveComponent from './TenantLiveComponent.js';
import EnforceWorkspacePolicy from './Middleware/EnforceWorkspacePolicy.js';
export default class FileAttachmentPanel extends TenantLiveComponent {
  static key = 'file-attachment-panel'; static view = 'live.enterprise.attachments'; static explicitActions = true;
  static actions = { finalizeUpload: action().auth().can('attachments.create').middleware(EnforceWorkspacePolicy).validate(([record]) => record && typeof record === 'object') };
  async mount(props = {}) { const tenantId = this.tenantId(props); await super.mount({ tenantId, attachments: [] }); }
  async finalizeUpload(record) {
    const safe = { id: String(record.id || ''), name: String(record.name || '').slice(0, 255), uri: String(record.uri || ''), size: Number(record.size || 0) };
    if (!safe.id || !safe.uri) throw Object.assign(new Error('Upload finalization record is invalid.'), { code: 'LIVE_UPLOAD_FINALIZE_RECORD_INVALID', status: 422 });
    this.state.attachments.push(safe);
    await this.service('events', false)?.dispatch?.('attachment.created', { tenantId: this.state.tenantId, attachment: safe });
  }
}
