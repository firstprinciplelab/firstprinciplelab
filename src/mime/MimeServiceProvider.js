import mime from './index.js';

export class MimeServiceProvider {
    constructor(app) {
        this.app = app;
    }

    register() {
        // Allow injection via app.resolve('mime')
        this.app.singleton('mime', () => mime);
    }
}