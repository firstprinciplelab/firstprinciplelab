
'use strict';

function register(Colors) {
  const onLight = Colors.chooseOn({ space: 'rgb', r: 255, g: 255, b: 255, a: 1 }, { min: 4.5 });
  const onDark  = Colors.chooseOn({ space: 'rgb', r:   0, g:   0, b:   0, a: 1 }, { min: 4.5 });
  const infoC   = Colors.to('rgb', { space: 'oklch', L: 0.80, C: 0.08, H: 230 });
  const warnC   = Colors.to('rgb', { space: 'oklch', L: 0.80, C: 0.12, H:  80 });
  const errorC  = Colors.to('rgb', { space: 'oklch', L: 0.70, C: 0.18, H:  25 });

  Colors.logger = Object.freeze({
    info:  Colors.bold.fg([infoC.r, infoC.g, infoC.b]),
    warn:  Colors.bold.fg([warnC.r, warnC.g, warnC.b]),
    error: Colors.bold.fg([errorC.r, errorC.g, errorC.b])
  });

  return { ok: 1 };
}

export default { name: 'logger-palette', register };
