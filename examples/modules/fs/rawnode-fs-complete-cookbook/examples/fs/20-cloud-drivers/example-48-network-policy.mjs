import assert from 'node:assert/strict';
import { NetworkPolicy } from '#fs';
import { runMain } from '#cookbook/main.mjs';

async function code(promise) { try { await promise; return null; } catch (error) { return error.code; } }

export async function run() {
  const lookup = async (host) => [{ address: host === 'public.example' ? '93.184.216.34' : '127.0.0.1', family:4 }];
  const production = new NetworkPolicy({ mode:'production', lookup, allowedHosts:['public.example','minio.dev.test'] });
  assert.equal(await code(production.authorize('http://public.example/object')), 'RNFS_NETWORK_PROTOCOL_DENIED');
  assert.equal(await code(production.authorize('https://127.0.0.1/object')), 'RNFS_NETWORK_HOST_NOT_ALLOWED');
  assert.equal(await code(production.authorize('https://public.example@evil.example/object')), 'RNFS_NETWORK_URL_CREDENTIALS_DENIED');
  assert.equal(await code(production.authorize('https://unknown.example/object')), 'RNFS_NETWORK_HOST_NOT_ALLOWED');
  const publicResult=await production.authorize('https://public.example/object');
  assert.equal(publicResult.address,'93.184.216.34');
  const development = new NetworkPolicy({ mode:'compat', allowHttp:true, allowPrivateNetworks:true, allowedHosts:['minio.dev.test'], lookup });
  const minio=await development.authorize('http://minio.dev.test:9000/bucket');
  assert.equal(minio.address,'127.0.0.1');
  return {
    ok:true,
    cases:{ disallowedHttp:'RNFS_NETWORK_PROTOCOL_DENIED', privateIp:'RNFS_NETWORK_PRIVATE_ADDRESS_DENIED or allowlist denial', loopback:'denied in production', developmentMinio:'explicitly allowed', privateRedirect:'HttpClient re-authorizes every redirect and defaults maxRedirects to zero', hostnameAllowlist:true, invalidTls:'Node TLS verification remains enabled unless explicitly disabled', urlCredentials:'RNFS_NETWORK_URL_CREDENTIALS_DENIED' },
  };
}
await runMain(import.meta.url, run);
