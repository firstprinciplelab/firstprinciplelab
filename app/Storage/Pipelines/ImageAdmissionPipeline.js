'use strict';
import { StoragePipelineDefinition } from '#fs';
export default class ImageAdmissionPipeline { describe() { return StoragePipelineDefinition.create({ name: 'image-admission', beforeWrite: ['validate-size', 'validate-signature'], afterWrite: ['inspect-image', 'verify-integrity'], afterPublish: ['request-image-variants'], onFailure: ['quarantine'] }); } }
