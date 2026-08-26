'use strict';

// resources/assets/js/app/components/companions/PostCompanion.js
import { LiveCompanionComponent } from '#reactive/live';

export default class PostCompanion extends LiveCompanionComponent {
  static key = 'post-companion';
  static serverComponent = 'post';
  static serverActions = Object.freeze([]);
  state() { return { pending: false, error: null }; }
}
