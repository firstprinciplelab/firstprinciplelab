'use strict';

const IO_NAMES = new Set(['io', 'output', 'writer', 'console']);
const CONTEXT_NAMES = new Set(['context', 'ctx', 'commandcontext']);
const OPTIONS_NAMES = new Set(['options', 'opts', 'flags']);
const PAYLOAD_NAMES = new Set(['args', 'input', 'arguments', 'legacyargs', 'injectedoptions', 'nameoroptions']);

/**
 * Adapts provider-owned commands that predate the unified CommandContext.
 * Parameter inspection is used only in compatibility modes; new RawNode
 * Command subclasses always execute with handle() and consume this.input.
 */
export class LegacyCommandAdapter {
  constructor(options = {}) {
    this.legacyHandlerArguments = options.legacyHandlerArguments !== false;
  }

  async invoke(command, context) {
    if (typeof command === 'function' && typeof command.handle !== 'function') {
      return await command(context);
    }
    if (!command || typeof command.handle !== 'function') {
      throw new TypeError('Resolved command must expose handle().');
    }
    if (command.__rawNodeConsoleCommand === true) return await command.handle();
    const invocation = context.descriptor?.meta?.invocation ?? context.descriptor?.invocation ?? 'auto';
    if (!this.legacyHandlerArguments || invocation === 'none') return await command.handle();
    const args = this.argumentsFor(command.handle, context, invocation);
    return await command.handle.apply(command, args);
  }

  argumentsFor(handler, context, invocation = 'auto') {
    const input = context.input;
    const payload = input.payload();
    const options = input.optionValues();
    const positionals = flattenPositionals(input.positionalValues());
    const io = context.io.legacyConsole();

    if (invocation === 'object-io') return [payload, io];
    if (invocation === 'options') return [options];
    if (invocation === 'positionals-options') return [positionals, options];
    if (invocation === 'context') return [context];
    if (invocation === 'payload') return [payload];
    if (invocation === 'positionals') return positionals;

    const parameters = parameterDescriptors(handler);
    if (!parameters.length) return [];
    const output = [];
    let positionalIndex = 0;

    for (let index = 0; index < parameters.length; index++) {
      const parameter = parameters[index];
      const name = parameter.name.toLowerCase();
      if (parameter.destructuring === 'object') { output.push(payload); continue; }
      if (parameter.destructuring === 'array' || parameter.defaultStartsArray || (index === 0 && name === '_args')) {
        output.push([...positionals]);
        continue;
      }
      if (IO_NAMES.has(name)) { output.push(io); continue; }
      if (CONTEXT_NAMES.has(name)) { output.push(context); continue; }
      if (OPTIONS_NAMES.has(name)) { output.push(options); continue; }
      if (PAYLOAD_NAMES.has(name)) { output.push(payload); continue; }
      const definition = input.definition.argumentMap.get(parameter.name) || input.definition.argumentMap.get(name);
      if (definition) {
        output.push(input.argument(definition.name));
        positionalIndex++;
        continue;
      }
      if (positionalIndex < positionals.length) {
        output.push(positionals[positionalIndex++]);
        continue;
      }
      output.push(index === parameters.length - 1 ? options : undefined);
    }
    return output;
  }
}

function parameterDescriptors(fn) {
  let source;
  try { source = Function.prototype.toString.call(fn); } catch { return []; }
  const start = source.indexOf('(');
  if (start === -1) return [];
  let depth = 0;
  let quote = null;
  let end = -1;
  for (let index = start; index < source.length; index++) {
    const char = source[index];
    if ((char === '"' || char === "'" || char === '`') && source[index - 1] !== '\\') quote = quote === char ? null : quote || char;
    if (quote) continue;
    if (char === '(') depth++;
    else if (char === ')' && --depth === 0) { end = index; break; }
  }
  if (end === -1) return [];
  return splitTopLevel(source.slice(start + 1, end)).map(describeParameter);
}
function splitTopLevel(value) {
  const output = [];
  let start = 0;
  let depth = 0;
  let quote = null;
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if ((char === '"' || char === "'" || char === '`') && value[index - 1] !== '\\') quote = quote === char ? null : quote || char;
    if (quote) continue;
    if ('([{'.includes(char)) depth++;
    else if (')]}'.includes(char)) depth--;
    else if (char === ',' && depth === 0) {
      output.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }
  const final = value.slice(start).trim();
  if (final) output.push(final);
  return output;
}
function describeParameter(raw) {
  const value = raw.trim().replace(/^\.\.\./, '');
  const equal = topLevelEqual(value);
  const left = (equal === -1 ? value : value.slice(0, equal)).trim();
  const defaultValue = equal === -1 ? '' : value.slice(equal + 1).trim();
  const destructuring = left.startsWith('{') ? 'object' : left.startsWith('[') ? 'array' : null;
  const name = destructuring ? left : left.replace(/[^a-zA-Z0-9_$].*$/, '') || 'argument';
  return { raw, name, destructuring, defaultStartsArray: defaultValue.startsWith('['), defaultValue };
}
function topLevelEqual(value) {
  let depth = 0;
  let quote = null;
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if ((char === '"' || char === "'" || char === '`') && value[index - 1] !== '\\') quote = quote === char ? null : quote || char;
    if (quote) continue;
    if ('([{'.includes(char)) depth++;
    else if (')]}'.includes(char)) depth--;
    else if (char === '=' && depth === 0) return index;
  }
  return -1;
}
function flattenPositionals(values) {
  const output = [];
  for (const value of values) {
    if (Array.isArray(value)) output.push(...value);
    else output.push(value);
  }
  return output;
}

export default LegacyCommandAdapter;
