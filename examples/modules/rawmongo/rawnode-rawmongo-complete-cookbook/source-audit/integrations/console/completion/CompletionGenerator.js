'use strict';

import { compileSignature } from '../input/SignatureCompiler.js';

const GLOBAL_OPTIONS = Object.freeze([
  '--help', '--version', '--quiet', '--verbose', '--json', '--jsonl', '--plain', '--ansi',
  '--format=', '--no-color', '--no-interaction', '--yes', '--force', '--timeout=',
  '--tenant=', '--correlation-id=',
]);

export class CompletionGenerator {
  constructor(registry, options = {}) {
    if (!registry) throw new TypeError('CompletionGenerator requires a command registry.');
    this.registry = registry;
    this.extensions = options.extensions || null;
  }

  commands() {
    return this.registry.list({ includeHidden: false }).map((entry) => {
      const definition = compileSignature(entry.signature || entry.name);
      return {
        ...entry,
        aliases: [...(entry.aliases || [])],
        options: definition.options.map((option) => ({
          name: option.name,
          declaredName: option.declaredName || option.name,
          aliases: [...option.aliases],
          valueMode: option.valueMode,
          repeatable: option.repeatable,
          description: option.description || '',
        })),
      };
    });
  }

  suggest(command = null, prefix = '') {
    const normalizedPrefix = String(prefix || '').toLowerCase();
    if (!command) {
      return this.commands()
        .flatMap((entry) => [entry.name, ...entry.aliases])
        .filter((value) => value.startsWith(normalizedPrefix))
        .sort();
    }
    const entry = this.commands().find((item) => item.name === command || item.aliases.includes(command));
    if (!entry) return [];
    const values = [...GLOBAL_OPTIONS];
    for (const option of entry.options) {
      values.push(`--${option.declaredName}${option.valueMode === 'none' ? '' : '='}`);
      for (const alias of option.aliases) values.push(`-${alias}`);
    }
    for (const extension of this.extensions?.forCapability?.('completion') || []) {
      try {
        const extra = extension.implementation?.suggest?.({ command: entry, prefix }) || [];
        values.push(...extra);
      } catch {}
    }
    return [...new Set(values)].filter((value) => value.toLowerCase().startsWith(normalizedPrefix)).sort();
  }

  generate(shell = 'bash', options = {}) {
    const executable = executableName(options.executable || 'raw');
    const commands = this.commands();
    switch (String(shell || 'bash').toLowerCase()) {
      case 'zsh': return zsh(executable, commands);
      case 'fish': return fish(executable, commands);
      case 'powershell': case 'pwsh': return powershell(executable, commands);
      case 'bash': default: return bash(executable, commands);
    }
  }
}

function bash(executable, commands) {
  const commandWords = words(commands).join(' ');
  const cases = commands.map((command) => {
    const patterns = [command.name, ...command.aliases].map(shellPattern).join('|');
    return `    ${patterns}) opts=${bashQuote(optionsFor(command).join(' '))} ;;`;
  }).join('\n');
  return `# RawNode Console completion for ${executable}\n_${identifier(executable)}_complete() {\n  local cur cmd opts\n  cur="${'${COMP_WORDS[COMP_CWORD]}'}"\n  cmd="${'${COMP_WORDS[1]}'}"\n  if [[ ${'${COMP_CWORD}'} -le 1 ]]; then\n    COMPREPLY=( $(compgen -W ${bashQuote(commandWords)} -- "$cur") )\n    return\n  fi\n  case "$cmd" in\n${cases}\n    *) opts=${bashQuote(GLOBAL_OPTIONS.join(' '))} ;;\n  esac\n  COMPREPLY=( $(compgen -W "$opts" -- "$cur") )\n}\ncomplete -F _${identifier(executable)}_complete ${bashQuote(executable)}\n`;
}

function zsh(executable, commands) {
  const descriptions = commands.flatMap((command) => [command.name, ...command.aliases].map((name) => `${zshQuote(name)}:${zshQuote(command.description || name)}`)).join(' ');
  const cases = commands.map((command) => {
    const patterns = [command.name, ...command.aliases].map(shellPattern).join('|');
    const options = optionsFor(command).map((value) => zshQuote(value)).join(' ');
    return `      ${patterns}) _values 'option' ${options} ;;`;
  }).join('\n');
  return `#compdef ${executable}\n_${identifier(executable)}() {\n  local context state line\n  typeset -A opt_args\n  _arguments -C '1:command:->command' '*::arg:->args'\n  case $state in\n    command)\n      local -a commands\n      commands=(${descriptions})\n      _describe 'command' commands\n      ;;\n    args)\n      case $words[2] in\n${cases}\n        *) _values 'option' ${GLOBAL_OPTIONS.map(zshQuote).join(' ')} ;;\n      esac\n      ;;\n  esac\n}\ncompdef _${identifier(executable)} ${executable}\n`;
}

function fish(executable, commands) {
  const lines = [`# RawNode Console completion for ${executable}`];
  for (const command of commands) {
    for (const name of [command.name, ...command.aliases]) {
      lines.push(`complete -c ${fishQuote(executable)} -f -n '__fish_use_subcommand' -a ${fishQuote(name)} -d ${fishQuote(command.description || name)}`);
    }
    const condition = `__fish_seen_subcommand_from ${[command.name, ...command.aliases].map(fishQuote).join(' ')}`;
    for (const option of command.options) {
      const long = `-l ${fishQuote(option.declaredName)}`;
      const shorts = option.aliases.map((alias) => `-s ${fishQuote(alias)}`).join(' ');
      const value = option.valueMode === 'none' ? '' : ' -r';
      const description = option.description ? ` -d ${fishQuote(option.description)}` : '';
      lines.push(`complete -c ${fishQuote(executable)} -f -n ${fishQuote(condition)} ${long}${shorts ? ` ${shorts}` : ''}${value}${description}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

function powershell(executable, commands) {
  const commandJson = JSON.stringify(commands.map((command) => ({
    names: [command.name, ...command.aliases],
    options: optionsFor(command),
  })));
  return `# RawNode Console completion for ${executable}\nRegister-ArgumentCompleter -Native -CommandName ${psQuote(executable)} -ScriptBlock {\n  param($wordToComplete, $commandAst, $cursorPosition)\n  $catalog = ConvertFrom-Json @'\n${commandJson}\n'@\n  $elements = @($commandAst.CommandElements | ForEach-Object { $_.Extent.Text })\n  if ($elements.Count -le 2) {\n    $catalog.names | ForEach-Object { $_ } | Where-Object { $_ -like "$wordToComplete*" } | Sort-Object -Unique | ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }\n    return\n  }\n  $command = $elements[1]\n  $entry = $catalog | Where-Object { $_.names -contains $command } | Select-Object -First 1\n  $values = if ($entry) { $entry.options } else { @(${GLOBAL_OPTIONS.map(psQuote).join(', ')}) }\n  $values | Where-Object { $_ -like "$wordToComplete*" } | Sort-Object -Unique | ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterName', $_) }\n}\n`;
}

function optionsFor(command) {
  const values = [...GLOBAL_OPTIONS];
  for (const option of command.options) {
    values.push(`--${option.declaredName}${option.valueMode === 'none' ? '' : '='}`);
    for (const alias of option.aliases) values.push(`-${alias}`);
  }
  return [...new Set(values)].sort();
}
function words(commands) { return [...new Set(commands.flatMap((entry) => [entry.name, ...entry.aliases]))].sort(); }
function executableName(value) { const name = String(value || 'raw'); if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new TypeError('Completion executable contains unsafe characters.'); return name; }
function identifier(value) { return String(value).replace(/[^A-Za-z0-9_]/g, '_'); }
function shellPattern(value) { return String(value).replace(/([|()])/g, '\\$1'); }
function bashQuote(value) { return `'${String(value).replace(/'/g, `'"'"'`)}'`; }
function zshQuote(value) { return `'${String(value).replace(/'/g, `''`)}'`; }
function fishQuote(value) { return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`; }
function psQuote(value) { return `'${String(value).replace(/'/g, "''")}'`; }

export default CompletionGenerator;
