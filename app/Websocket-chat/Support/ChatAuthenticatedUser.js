'use strict';

// app/Websocket/Support/ChatAuthenticatedUser.js

import {chatError,
} from './ChatError.js';

const DEFAULT_GUARD = 'web';

/*
 * Keep compatibility with the application-level AuthMiddleware that stores
 * the authenticated user under request.session.user_id.
 */
const LEGACY_USER_KEYS = Object.freeze([
  'user_id',
  'userId',
  'auth_user_id',
  'authenticated_user_id',
]);

/**
 * Convert a RawMongo model, Auth provider record, or plain object into the
 * bounded public identity exposed by Chat.
 *
 * Sensitive account and authentication fields are intentionally omitted.
 */
export function toPublicChatUser(user) {
  if (!user) {
    return null;
  }

  const id = firstText(
    readValue(user, 'id'),
    readValue(user, '_id'),
  );

  if (!id) {
    return null;
  }

  const firstName = firstText(
    readValue(user, 'first_name'),
    readValue(user, 'firstName'),
  );

  const lastName = firstText(
    readValue(user, 'last_name'),
    readValue(user, 'lastName'),
  );

  const fullName = [
    firstName,
    lastName,
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  const displayName = firstText(
    readValue(user, 'displayName'),
    readValue(user, 'display_name'),
    readValue(user, 'name'),
    fullName,
    readValue(user, 'username'),
    readValue(user, 'email'),
    'Member',
  );

  return Object.freeze({
    id,
    displayName,

    username:
      nullableText(
        readValue(
          user,
          'username',
        ),
      ),

    role:
      nullableText(
        readValue(
          user,
          'role',
        ),
      ) ||
      'member',

    status:
      nullableText(
        readValue(
          user,
          'status',
        ),
      ) ||
      'active',

    avatarUrl:
      nullableText(
        readValue(
          user,
          'avatarUrl',
        ) ??
        readValue(
          user,
          'avatar_url',
        ) ??
        readValue(
          user,
          'avatar',
        ),
      ),

    guest: false,
  });
}

/**
 * Resolve the optional authenticated user for the HTTP Chat page.
 *
 * The route must run the `session` middleware before this function.
 */
export async function resolveHttpChatUser(
  app,
  request,
  response,
) {
  const existing =
    toPublicChatUser(
      request?.user,
    );

  if (existing) {
    return assertActive(
      existing,
    );
  }

  const auth =
    safeResolve(
      app,
      'auth',
    );

  if (
    !auth ||
    !request?.session
  ) {
    return null;
  }

  const rawRequest =
    request.raw ||
    request;

  const rawResponse =
    response?.raw ||
    response ||
    null;

  try {
    const guard =
      createGuard(
        auth,
        request.session,
        rawRequest,
        rawResponse,
      );

    const user =
      await retrieveSessionUser(
        auth,
        request.session,
        guard,
      );

    if (!user) {
      return null;
    }

    /*
     * Preserve the normal HTTP request contract for views and downstream
     * application code.
     */
    request.user = user;
    request.auth = guard || null;

    return assertActive(
      toPublicChatUser(
        user,
      ),
    );
  } catch (cause) {
    throw chatError(
      'The authenticated chat user could not be resolved.',
      'CHAT_STORAGE_UNAVAILABLE',
      {
        status: 503,
        retryable: true,
        expose: false,
        cause,
      },
    );
  }
}

/**
 * Resolve the WebSocket principal from the same signed session cookie used by
 * the HTTP application.
 *
 * The browser sends this cookie automatically because the WebSocket endpoint
 * is same-origin.
 */
export async function resolveWebSocketChatUser(
  app,
  request,
  options = {},
) {
  const socket =
    request?.socket ||
    null;

  /*
   * A trusted upstream WebSocket middleware may already have resolved a
   * principal. Never replace an authenticated server-owned identity with
   * browser query data.
   */
  const existing =
    request?.user ||
    socket?.data?.user ||
    socket?.data?.principal ||
    null;

  if (
    options.force !== true &&
    existing &&
    existing.guest !== true
  ) {
    return assertActive(
      toPublicChatUser(
        existing,
      ),
    );
  }

  const rawRequest =
    socket?.request ||
    request?.raw ||
    null;

  const cookieHeader =
    firstText(
      socket?.handshake
        ?.headers
        ?.cookie,

      rawRequest
        ?.headers
        ?.cookie,

      request
        ?.headers
        ?.cookie,
    );

  if (!cookieHeader) {
    return null;
  }

  const sessions =
    safeResolve(
      app,
      'session',
    ) ||
    safeResolve(
      app,
      'session.manager',
    );

  const auth =
    safeResolve(
      app,
      'auth',
    );

  if (
    !sessions ||
    typeof sessions.getSession !==
      'function' ||
    !auth
  ) {
    throw chatError(
      'Authenticated chat sessions are temporarily unavailable.',
      'CHAT_STORAGE_UNAVAILABLE',
      {
        status: 503,
        retryable: true,
        expose: false,
      },
    );
  }

  let loaded;

  try {
    loaded =
      await sessions.getSession(
        cookieHeader,
        {
          request:
            rawRequest,

          req:
            rawRequest,

          secure:
            secureRequest(
              rawRequest,
              socket,
            ),
        },
      );
  } catch (cause) {
    throw chatError(
      'The authenticated chat session could not be loaded.',
      'CHAT_STORAGE_UNAVAILABLE',
      {
        status: 503,
        retryable: true,
        expose: false,
        cause,
      },
    );
  }

  if (
    !loaded?.session ||
    typeof loaded.session !==
      'object'
  ) {
    return null;
  }

  /*
   * A read-compatible session view supports both:
   *
   *   session.get('login_web')
   *   session.user_id
   *
   * This keeps the bridge compatible with RawNode Auth and the application's
   * existing AuthMiddleware.
   */
  const session =
    createSessionView(
      loaded.session,
    );

  try {
    const guard =
      createGuard(
        auth,
        session,
        rawRequest,
        null,
      );

    const user =
      await retrieveSessionUser(
        auth,
        session,
        guard,
      );

    if (!user) {
      return null;
    }

    return assertActive(
      toPublicChatUser(
        user,
      ),
    );
  } catch (cause) {
    if (
      String(
        cause?.code ||
        '',
      ).startsWith('CHAT_')
    ) {
      throw cause;
    }

    throw chatError(
      'The authenticated chat user could not be loaded.',
      'CHAT_STORAGE_UNAVAILABLE',
      {
        status: 503,
        retryable: true,
        expose: false,
        cause,
      },
    );
  }
}

// function createGuard(
//   auth,
//   session,
//   request,
//   response,
// ) {
//   if (
//     typeof auth?.guard !==
//     'function'
//   ) {
//     return null;
//   }

//   return auth.guard(
//     DEFAULT_GUARD,
//     {
//       session,

//       req:
//         request,

//       request,

//       res:
//         response,

//       response,
//     },
//   );
// }


function createGuard(
  auth,
  session,
  request,
  response,
) {
  /*
   * Do not call auth.guard() here.
   *
   * auth.guard() owns the HTTP request-scoped AuthRequestContext lifecycle.
   * A WebSocket connection outlives its original HTTP upgrade request, whose
   * AuthRequestContext may already be closed when later socket events arrive.
   *
   * auth.resolve() creates an uncached guard directly from the explicit
   * session and does not consult or reuse the HTTP request scope.
   */
  if (
    typeof auth?.resolve !==
    'function'
  ) {
    return null;
  }

  const guardName =
    auth.getDefaultDriver?.() ||
    DEFAULT_GUARD;

  const guard =
    auth.resolve(
      guardName,
      {
        session,

        req:
          request,

        request,

        res:
          response,

        response,
      },
    );

  /*
   * The direct resolve path does not pass through AuthManager.guard(), which
   * normally attaches the Gate. Add it explicitly for full guard parity.
   */
  if (
    guard &&
    typeof guard.setGate ===
      'function' &&
    typeof auth.gate ===
      'function'
  ) {
    guard.setGate(
      auth.gate(),
    );
  }

  return guard;
}

/**
 * Resolve the user ID stored by either the current RawNode SessionGuard or the
 * application's existing session.user_id authentication convention.
 */
async function retrieveSessionUser(
  auth,
  session,
  guard,
) {
  const guardName =
    guard?.name ||
    DEFAULT_GUARD;

  const candidateKeys =
    uniqueStrings([
      guard?.sessionKey,
      guard?.userKey,
      guard?.getName?.(),
      `login_${guardName}`,
      ...LEGACY_USER_KEYS,
    ]);

  let userId = null;

  for (
    const key
    of candidateKeys
  ) {
    const value =
      readSessionValue(
        session,
        key,
      );

    if (
      value !== undefined &&
      value !== null &&
      String(value).trim() !==
        ''
    ) {
      userId = value;
      break;
    }
  }

  if (userId == null) {
    return null;
  }

  const provider =
    guard?.provider ||
    resolveAuthProvider(
      auth,
      guardName,
    );

  if (
    !provider ||
    typeof provider.retrieveById !==
      'function'
  ) {
    throw new Error(
      'The configured Auth user provider cannot retrieve users by ID.',
    );
  }

  return await provider.retrieveById(
    userId,
  );
}

function resolveAuthProvider(
  auth,
  guardName,
) {
  if (
    typeof auth?.getProvider !==
    'function'
  ) {
    return null;
  }

  const providerName =
    auth?.config
      ?.guards
      ?.[guardName]
      ?.provider ||
    auth?.getDefaultProvider?.() ||
    'users';

  return auth.getProvider(
    providerName,
  );
}

function readSessionValue(
  session,
  key,
) {
  if (
    !session ||
    !key
  ) {
    return undefined;
  }

  if (
    typeof session.get ===
    'function'
  ) {
    try {
      const value =
        session.get(key);

      if (
        value !==
        undefined
      ) {
        return value;
      }
    } catch {}
  }

  try {
    return session[key];
  } catch {
    return undefined;
  }
}

function assertActive(user) {
  if (!user) {
    return null;
  }

  if (
    user.status &&
    String(user.status)
      .trim()
      .toLowerCase() !==
        'active'
  ) {
    throw chatError(
      'This user account is not active.',
      'CHAT_ROOM_FORBIDDEN',
      {
        status: 403,
        expose: true,
      },
    );
  }

  return user;
}

function createSessionView(data) {
  const view =
    Object.assign(
      Object.create(null),
      data ||
      {},
    );

  Object.defineProperties(
    view,
    {
      get: {
        enumerable: false,

        value(
          key,
          fallback = null,
        ) {
          return Object.prototype
            .hasOwnProperty.call(
              view,
              key,
            )
              ? view[key]
              : fallback;
        },
      },

      has: {
        enumerable: false,

        value(key) {
          return Object.prototype
            .hasOwnProperty.call(
              view,
              key,
            );
        },
      },
    },
  );

  return view;
}

function secureRequest(
  request,
  socket,
) {
  if (
    request?.socket
      ?.encrypted === true ||
    socket?.request
      ?.socket
      ?.encrypted === true
  ) {
    return true;
  }

  const forwarded =
    firstText(
      request?.headers
        ?.[
          'x-forwarded-proto'
        ],

      socket?.handshake
        ?.headers
        ?.[
          'x-forwarded-proto'
        ],
    );

  return String(
    forwarded ||
    '',
  )
    .split(',')[0]
    .trim()
    .toLowerCase() ===
      'https';
}

function readValue(
  source,
  key,
) {
  if (!source) {
    return undefined;
  }

  if (
    typeof source.get ===
    'function'
  ) {
    try {
      const value =
        source.get(key);

      if (
        value !==
        undefined
      ) {
        return value;
      }
    } catch {}
  }

  try {
    return source[key];
  } catch {
    return undefined;
  }
}

function uniqueStrings(values) {
  return [
    ...new Set(
      values
        .map((value) =>
          nullableText(
            value,
          ))
        .filter(Boolean),
    ),
  ];
}

function firstText(...values) {
  for (
    const value
    of values
  ) {
    const normalized =
      nullableText(
        value,
      );

    if (normalized) {
      return normalized;
    }
  }

  return null;
}

function nullableText(value) {
  if (
    value === undefined ||
    value === null
  ) {
    return null;
  }

  const normalized =
    String(value).trim();

  return normalized ||
    null;
}

function safeResolve(
  app,
  key,
  fallback = null,
) {
  try {
    return app?.resolve?.(
      key,
    ) ??
      fallback;
  } catch {
    return fallback;
  }
}
