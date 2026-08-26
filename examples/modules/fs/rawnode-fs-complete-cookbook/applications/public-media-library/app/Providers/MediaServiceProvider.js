import MediaStorageService from '../Services/MediaStorageService.js';
export class MediaServiceProvider {
  constructor(app) { this.app = app; }
  register() {
    this.app.singleton('media.storage', () => new MediaStorageService(this.app.storage(), { disk: 'public', publicUrl: '/assets/images', maxBytes: 5 * 1024 * 1024 }));
  }
  async boot() { this.app.resolve('media.storage'); }
  async teardown() {}
}
export default MediaServiceProvider;
