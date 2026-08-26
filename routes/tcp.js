'use strict';

// routes/tcp.js

import Tcp from '#routes-tcp';
import UserController from '#tcp-controllers/UserController.js';

Tcp.group({ prefix: '/v1', name: 'tcp.v1.' }, () => {
  Tcp.get('/users/:id', [UserController, 'show']).name('users.show').where('id', /^\d+$/);
});

Tcp.event('user:presence', [UserController, 'presence'])
  .name('tcp.user.presence')
  .ack('required');
