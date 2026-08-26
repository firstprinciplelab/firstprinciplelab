
'use strict';
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);


/** Lazy Colors import to avoid cycles */
function getColors() {
  try { return require('../colors'); } catch (e) { return null; }
}

const ASCII = {
  complete: '#',
  incomplete: '-',
  head: '>',
};

const UTF = {
  complete: '█',
  incomplete: '░',
  head: '▮',
};

const SPINNERS = {
  dots: ['⠋','⠙','⠹','⠸','⠼','⠴','⠦','⠧','⠇','⠏'],
  line: ['-','\\','|','/'],
  moon: ['🌑','🌒','🌓','🌔','🌕','🌖','🌗','🌘'],
  braille: ['⣾','⣽','⣻','⢿','⡿','⣟','⣯','⣷'],
};

const DefaultTheme = {
  symbols: UTF,
  spinner: SPINNERS.dots,
  // Style builders come from rawnode-colors; if unavailable, pass-through
  barComplete: (s) => {
    const C = getColors();
    return C ? C.bold.fg('#22c55e')(s) : s;
  },
  barIncomplete: (s) => {
    const C = getColors();
    return C ? C.dim(s) : s;
  },
  barHead: (s) => {
    const C = getColors();
    return C ? C.bold.fg('#16a34a')(s) : s;
  },
};

export default {
  DefaultTheme,
  SPINNERS,
  ASCII,
  UTF,
};
