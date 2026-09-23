'use strict';

import FileDownloadController from './FileDownloadController.js';
import { requireStudioActor } from '#app/Studio/Runtime/StudioIdentityContext.js';

export default class SecureFileDownloadController extends FileDownloadController {
  async download(req, res) {
    req.fileActor = await requireStudioActor(req, res);
    return super.download(req, res);
  }
}
