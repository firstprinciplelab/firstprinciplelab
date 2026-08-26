'use strict';
import { StoragePolicyDefinition } from '#fs';
export default class PrivateDocumentPolicy { evaluate() { return StoragePolicyDefinition.create({ visibility: 'private', maxBytes: '100MiB', requireIntegrity: true, requireEncryption: true, requireTenant: true, rejectMimeMismatch: true, quarantineOnFailure: true, retention: '7y' }); } }
