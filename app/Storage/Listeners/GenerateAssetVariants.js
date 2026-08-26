'use strict';
export default class GenerateAssetVariants { constructor(app) { this.app = app; } async handle(event) { const studio = this.app.resolve('storage.studio'); for (const item of event?.payload?.variants?.create || []) studio.mediaQueue.submit(item); } }
