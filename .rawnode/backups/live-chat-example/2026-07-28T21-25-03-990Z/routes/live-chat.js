'use strict';

import { Router } from '#Router';
import { normalizeChatRoom } from '#app/Support/LiveChat.js';

function bool(value, fallback = true) {
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
}

function int(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : fallback;
}

function requestUser(req) {
  try {
    if (typeof req?.user === 'function') return req.user();
    if (req?.user && typeof req.user === 'object') return req.user;
    if (req?.auth?.user && typeof req.auth.user === 'object') return req.auth.user;
  } catch {}
  return null;
}

if (bool(process.env.LIVE_CHAT_ENABLED, true)) {
  const path = process.env.LIVE_CHAT_PATH || '/live-chat';

  Router.get(path, async (req, res) => {
    const user = requestUser(req);
    const chatRoom = normalizeChatRoom(
      process.env.LIVE_CHAT_ROOM || 'public.chat.general',
      'public.chat.general',
    );

    return res.render('live.chat.index', {
      title: process.env.LIVE_CHAT_TITLE || 'RawNode Live Chat',
      chatRoom,
      pageSize: int(process.env.LIVE_CHAT_PAGE_SIZE, 100),
      maxMessageLength: int(process.env.LIVE_CHAT_MAX_MESSAGE_LENGTH, 1000),
      maxDisplayNameLength: int(process.env.LIVE_CHAT_MAX_DISPLAY_NAME_LENGTH, 40),
      defaultName: user?.name || user?.display_name || user?.email || '',
    });
  }).name('examples.live-chat');
}

export default Router;
