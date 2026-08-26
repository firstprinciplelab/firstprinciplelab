'use strict';

import createAppMenu
  from '#configs/navigation/app.js';

import {
  APP_SHELL,
  appRenderOptions,
} from '#app/Support/Sdspa/AppShell.js';

function requestPath(req) {
  try {
    return new URL(
      String(req?.url || '/app/dashboard'),
      'http://rawnode.local',
    ).pathname;
  } catch {
    return '/app/dashboard';
  }
}

export default class AppController {
  async dashboard(req, res) {
    return await this.renderPage(
      req,
      res,
      'app.dashboard',
      {
        pageKey: 'app.dashboard',
        title: 'Dashboard',
        description:
          'RawNode application overview rendered inside the persistent Vuexy shell.',
      },
    );
  }

  async customers(req, res) {
    return await this.renderPage(
      req,
      res,
      'app.page',
      {
        pageKey: 'app.customers',
        title: 'Customers',
        heading: 'Customers',
        description:
          'Manage customer records without replacing the application shell.',
        icon: 'tabler-users',
      },
    );
  }

  async orders(req, res) {
    return await this.renderPage(
      req,
      res,
      'app.page',
      {
        pageKey: 'app.orders',
        title: 'Orders',
        heading: 'Orders',
        description:
          'Review and manage application orders through an SDSPA page.',
        icon: 'tabler-shopping-cart',
      },
    );
  }

  async reports(req, res) {
    return await this.renderPage(
      req,
      res,
      'app.page',
      {
        pageKey: 'app.reports',
        title: 'Reports',
        heading: 'Reports',
        description:
          'Server-rendered reports committed transactionally into #app.',
        icon: 'tabler-chart-bar',
      },
    );
  }

  async profile(req, res) {
    return await this.renderPage(
      req,
      res,
      'app.page',
      {
        pageKey: 'app.settings.profile',
        title: 'Profile Settings',
        heading: 'Profile Settings',
        description:
          'Update account profile information.',
        icon: 'tabler-user',
      },
    );
  }

  async security(req, res) {
    return await this.renderPage(
      req,
      res,
      'app.page',
      {
        pageKey: 'app.settings.security',
        title: 'Security Settings',
        heading: 'Security Settings',
        description:
          'Manage authentication and account security controls.',
        icon: 'tabler-shield-lock',
      },
    );
  }

  async renderPage(req, res, view, data = {}) {
    const currentPath = requestPath(req);

    return await res.render(
      view,
      {
        appName:
          process.env.APP_NAME
          || 'RawNode',

        homeUrl: '/app/dashboard',

        currentYear:
          new Date().getUTCFullYear(),

        appLayoutVersion:
          APP_SHELL.version,

        appLayoutKey:
          APP_SHELL.key,

        appBuildId:
          APP_SHELL.buildId,

        appCurrentPath:
          currentPath,

        appMenu:
          createAppMenu(currentPath),

        ...data,
      },
      appRenderOptions({
        title: data.title,

        metadata: {
          page: data.pageKey || view,
          area: 'application',
        },
      }),
    );
  }
}