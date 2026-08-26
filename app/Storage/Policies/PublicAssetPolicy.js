'use strict';
import { StoragePolicyDefinition } from '#fs';
export default class PublicAssetPolicy { evaluate() { return StoragePolicyDefinition.create({ visibility: 'public', maxBytes: '50MiB', requireIntegrity: true, rejectMimeMismatch: true, rejectActiveSvg: true, quarantineOnFailure: true }); } }
