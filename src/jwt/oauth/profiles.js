'use strict';

export const oauthProfiles = Object.freeze({
  accessToken: Object.freeze({
    name: 'oauth-access-token', typ: 'at+jwt',
    requiredClaims: ['iss', 'sub', 'aud', 'exp', 'iat', 'client_id'],
    maxLifetime: '1h',
  }),
  idToken: Object.freeze({
    name: 'oidc-id-token', typ: 'JWT',
    requiredClaims: ['iss', 'sub', 'aud', 'exp', 'iat'],
    requireAzpForMultipleAudiences: true,
  }),
  clientAssertion: Object.freeze({
    name: 'oauth-client-assertion', typ: 'JWT',
    requiredClaims: ['iss', 'sub', 'aud', 'exp', 'iat', 'jti'],
    requireJti: true,
    maxLifetime: '5m',
  }),
});

export function installOAuthProfiles(registry) {
  registry.register('oauth-access-token', oauthProfiles.accessToken, { replace: true });
  registry.register('oidc-id-token', oauthProfiles.idToken, { replace: true });
  registry.register('oauth-client-assertion', oauthProfiles.clientAssertion, { replace: true });
  return registry;
}
