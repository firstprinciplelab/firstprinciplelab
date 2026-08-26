'use strict';

import { Router } from '#Router';

Router
  .sdspa('/about', 'about')
  .title('About')
  .name('about');

export default Router;
