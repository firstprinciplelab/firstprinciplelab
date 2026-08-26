'use strict';

import path from 'node:path';
import { LiveStoryDefinition } from '../contracts/LiveStoryDefinition.js';
import { importFresh, kebab, listFiles, rootOf } from '../support/index.js';
import { LiveStudioNotFoundError } from '../errors/LiveStudioError.js';

export class LiveStoryLoader {
  constructor({ app = null, root = null, path: storiesPath = 'resources/live/stories' } = {}) {
    this.root = rootOf(app, root || process.cwd());
    this.path = storiesPath;
    this.cache = new Map();
  }

  async list(component = null, { refresh = false } = {}) {
    if (refresh) this.cache.clear();
    const directory = path.resolve(this.root, this.path);
    const files = await listFiles(directory, { extensions: ['.js', '.mjs'] });
    const output = [];
    for (const file of files) {
      const relative = path.relative(directory, file).replaceAll(path.sep, '/');
      const [folder] = relative.split('/');
      if (component && kebab(component) !== kebab(folder)) continue;
      const key = `${file}`;
      let story = this.cache.get(key);
      if (!story) {
        const module = await importFresh(file);
        const raw = module.default || module.story || {};
        story = new LiveStoryDefinition({
          component: raw.component || folder,
          name: raw.name || path.basename(file, path.extname(file)),
          ...raw,
        });
        this.cache.set(key, story);
      }
      output.push(story);
    }
    return output.sort((a, b) => `${a.component}:${a.id}`.localeCompare(`${b.component}:${b.id}`));
  }

  async get(component, story = 'default') {
    const stories = await this.list(component);
    const key = kebab(story);
    const found = stories.find((entry) => entry.id === key || kebab(entry.name) === key);
    if (!found) throw new LiveStudioNotFoundError('Live story', `${component}:${story}`);
    return found;
  }
}

export default LiveStoryLoader;
