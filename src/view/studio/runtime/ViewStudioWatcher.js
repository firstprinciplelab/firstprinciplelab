'use strict';

import fs from 'node:fs';
import path from 'node:path';

import {
  resolveInside,
  rootOf,
} from '../support/index.js';

export class ViewStudioWatcher {
  constructor(options = {}) {
    this.app =
      options.app || null;

    this.root =
      path.resolve(
        options.root
        || rootOf(this.app),
      );

    this.paths =
      (
        options.paths
        || [
          'app/View',
          'resources/views',
          'resources/view-studio',
        ]
      )
        .map(
          (entry) => (
            resolveInside(
              this.root,
              entry,
              'View Studio watch path',
            )
          ),
        );

    this.debounceMs =
      Math.max(
        10,
        Number(options.debounceMs)
          || 100,
      );

    this.persistent =
      options.persistent === true;

    this.watchers = [];
    this.timer = null;
    this.closed = false;
    this.callback =
      options.callback
      || (() => {});
  }

  start() {
    if (this.watchers.length) {
      return this.status();
    }

    for (const directory of this.paths) {
      try {
        const onChange =
          (
            eventType,
            filename,
          ) => {
            clearTimeout(
              this.timer,
            );

            this.timer =
              setTimeout(
                () => {
                  void this.callback({
                    eventType,
                    filename:
                      filename
                        ? String(filename)
                        : null,
                    directory,
                  });
                },
                this.debounceMs,
              );

            this.timer.unref?.();
          };

        let watcher;

        try {
          watcher =
            fs.watch(
              directory,
              {
                recursive: true,
                persistent:
                  this.persistent,
              },
              onChange,
            );
        } catch (error) {
          if (
            error?.code
            !== 'ERR_FEATURE_UNAVAILABLE_ON_PLATFORM'
          ) {
            throw error;
          }

          watcher =
            fs.watch(
              directory,
              {
                recursive: false,
                persistent:
                  this.persistent,
              },
              onChange,
            );
        }

        this.watchers.push(
          watcher,
        );
      } catch (error) {
        if (
          error?.code !== 'ENOENT'
        ) {
          throw error;
        }
      }
    }

    return this.status();
  }

  status() {
    return {
      active:
        this.watchers.length > 0,
      paths:
        this.paths,
      watchers:
        this.watchers.length,
      persistent:
        this.persistent,
      debounceMs:
        this.debounceMs,
    };
  }

  async close() {
    if (this.closed) {
      return;
    }

    this.closed = true;

    clearTimeout(this.timer);

    for (const watcher of this.watchers) {
      watcher.close();
    }

    this.watchers = [];
  }
}

export default ViewStudioWatcher;
