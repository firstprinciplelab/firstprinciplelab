'use strict';

import {
  RAWMONGO_SUBMODULES,
  rawMongoSubmodule,
} from '../../../../../config/docs/menus/rawmongo/catalog.js';

export default class RawMongoController {
  index(req, res) {
    return res.docs(
      'docs.rawmongo.index',
      {
        docsVersion: '1.x',
        docsBase: '/docs/1.x',
        docsNode: 'framework.rawmongo',
        docPath: 'rawmongo',
        rawMongoSubmodules: RAWMONGO_SUBMODULES,
      },
      {
        layout: 'layouts/docs',
        toc: true,
        tocDepth: 3,
        components: true,
      },
    );
  }

  /**
   * Optional generic landing-page action. Keep all deeper submodule routes
   * (for example /rawmongo/admin/security) before this route if you use it.
   */
  submodule(req, res) {
    const slug = String(req?.params?.module || '').trim().toLowerCase();
    const submodule = rawMongoSubmodule(slug);

    if (!submodule) {
      return res.status(404).render('errors.404', {
        message: 'RawMongo documentation module not found.',
      });
    }

    return res.docs(
      `docs.rawmongo.${submodule.slug}.index`,
      {
        docsVersion: '1.x',
        docsBase: '/docs/1.x',
        docsNode: `framework.rawmongo.${submodule.slug}`,
        docPath: `rawmongo/${submodule.slug}`,
        rawMongoSubmodule: submodule,
      },
      {
        layout: 'layouts/docs',
        toc: true,
        tocDepth: 3,
        components: true,
      },
    );
  }
}
