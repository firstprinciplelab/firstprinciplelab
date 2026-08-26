
export default (className = {}) => ({
    currentConfig: {},
    settings: {},
    lineBuffer: '',
    currentConfig: {},
    _watcher: null,
    _watchDebounce: null,
    schemaValidator: className.schemaValidator || null,
    logger: options.logger || console,
        // Parser hooks
    keyParsers : [],
    subscribers: new Map(),
});

