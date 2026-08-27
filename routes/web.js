'use strict';

// routes/web.js

import { Router } from '#Router';
import PublicSiteController from '#controllers/PublicSiteController.js';

/* -------------------------------------------------------------------------- */
/*  First Principle Lab public institutional surface                          */
/* -------------------------------------------------------------------------- */

Router.get('/', [PublicSiteController, 'home'])
  .name('home')
  .withoutSession()
  .meta({ public: true, section: 'home' });

Router.get('/research', [PublicSiteController, 'research'])
  .name('research.index')
  .withoutSession()
  .meta({ public: true, section: 'research' });

Router.get('/technologies', [PublicSiteController, 'technologies'])
  .name('technologies.index')
  .withoutSession()
  .meta({ public: true, section: 'technologies' });

Router.get('/publications', [PublicSiteController, 'publications'])
  .name('publications.index')
  .withoutSession()
  .meta({ public: true, section: 'publications' });

Router.get('/academy', [PublicSiteController, 'academy'])
  .name('academy.index')
  .withoutSession()
  .meta({ public: true, section: 'academy' });

Router.get('/community', [PublicSiteController, 'community'])
  .name('community.index')
  .withoutSession()
  .meta({ public: true, section: 'community' });

Router.get('/studio', [PublicSiteController, 'studio'])
  .name('studio.index')
  .withoutSession()
  .meta({ public: true, section: 'studio' });

/* -------------------------------------------------------------------------- */
/*  Temporary technology link-integrity bridges                               */
/* -------------------------------------------------------------------------- */

Router.get('/technologies/rawnode', [PublicSiteController, 'rawnode'])
  .name('technologies.rawnode')
  .withoutSession()
  .meta({ public: true, section: 'technologies', bridge: true });

Router.get('/technologies/rawnode/architecture', [PublicSiteController, 'rawnodeArchitecture'])
  .name('technologies.rawnode.architecture')
  .withoutSession()
  .meta({ public: true, section: 'technologies', bridge: true });

Router.get('/technologies/rawrust', [PublicSiteController, 'rawrust'])
  .name('technologies.rawrust')
  .withoutSession()
  .meta({ public: true, section: 'technologies', bridge: true });

Router.get('/technologies/rawpress', [PublicSiteController, 'rawpress'])
  .name('technologies.rawpress')
  .withoutSession()
  .meta({ public: true, section: 'technologies', bridge: true });

Router.get('/favicon.ico', (_req, res) => res.status(204).send())
  .name('favicon')
  .withoutSession();

/* -------------------------------------------------------------------------- */
/*  Public HTML fallback                                                       */
/* -------------------------------------------------------------------------- */

Router.get('*', [PublicSiteController, 'notFound'])
  .name('public.not-found')
  .withoutSession()
  .meta({ public: true, fallback: true });

export default Router;