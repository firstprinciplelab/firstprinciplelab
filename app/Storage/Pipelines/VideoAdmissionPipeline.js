'use strict';
import { StoragePipelineDefinition } from '#fs';
export default class VideoAdmissionPipeline { describe() { return StoragePipelineDefinition.create({ name: 'video-admission', beforeWrite: ['validate-size', 'validate-container'], afterWrite: ['inspect-video', 'verify-integrity'], afterPublish: ['request-poster', 'request-web-variant'], onFailure: ['quarantine'] }); } }
