import { DataStudioServer } from '#rawmongo/studio';

export function createLocalStudio(options = {}) {
  return new DataStudioServer({
    host: options.host || '127.0.0.1',
    port: options.port || 0,
    readOnly: options.readOnly !== false,
    allowRemote: options.allowRemote === true,
    authorize: options.authorize || (async () => true),
  });
}

export default createLocalStudio;
