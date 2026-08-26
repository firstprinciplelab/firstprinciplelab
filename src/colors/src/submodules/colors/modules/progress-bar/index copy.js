'use strict';

// Historical duplicate entry point retained as a zero-side-effect adapter.
// The previous copy started demo timers at import time and did not call super()
// in its Transform subclass. Existing imports now receive the canonical,
// managed ProgressBar implementation instead.
import { ProgressBar as EnterpriseProgressBar } from '../../../../components/progress/ProgressBar.js';

export class ProgressBar extends EnterpriseProgressBar {}
export const progressBar = (options = {}) => new ProgressBar(options);

export default Object.freeze({ ProgressBar, progressBar });
