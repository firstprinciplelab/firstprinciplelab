'use strict';

export function resolveService(command, key, fallback = null) {
  const app = command?.app || command?.application || command?.container?.app || null;
  try {
    return app?.resolve?.(key)
      ?? app?.container?.resolve?.(key)
      ?? command?.container?.resolve?.(key)
      ?? fallback;
  } catch { return fallback; }
}

export function write(command, value = '') {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  if (typeof command?.line === 'function') return command.line(text);
  if (typeof command?.info === 'function') return command.info(text);
  command?.output?.write?.(`${text}\n`);
  if (!command?.output) console.log(text);
}

export function option(command, name, fallback = undefined) {
  try {
    if (typeof command?.option === 'function') return command.option(name, fallback);
    if (typeof command?.getOption === 'function') return command.getOption(name) ?? fallback;
    return command?.options?.[name] ?? fallback;
  } catch { return fallback; }
}
