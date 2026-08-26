'use strict';

export class DemoCommand {
  constructor(colors) { this.colors = colors; }

  async handle(options = {}) {
    const level = options.level == null ? undefined : Number(options.level);
    const colors = level == null ? this.colors : this.colors.withLevel(level);
    const lines = [
      colors.bold.cyan('RawNode Colors Enterprise'),
      '',
      `${colors.role('success')('SUCCESS')}  Production runtime initialized`,
      `${colors.role('warning')('WARNING')}  Capability-aware degradation enabled`,
      `${colors.role('error')('ERROR')}    Safe terminal controls are enforced`,
      `${colors.role('info')('INFO')}     StyledText supports ANSI, plain, HTML, and tokens`,
      '',
      colors.gradient(['#00d4ff', '#8b5cf6', '#ff3366']).apply('Perceptual gradient rendering'),
      '',
      colors.table([
        ['Feature', 'State'],
        ['v1 compatibility', 'preserved'],
        ['backpressure', 'bounded'],
        ['plugins/themes', 'isolated'],
        ['dependencies', 'zero'],
      ], { maxWidth: Number(options.width) || 72 }).render(),
    ];
    if (colors !== this.colors) await colors.dispose();
    return lines.join('\n');
  }
}

export default DemoCommand;
