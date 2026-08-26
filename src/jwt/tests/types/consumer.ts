import jwt, {
  JwtRuntime,
  KeyRing,
  type JwtPayload,
  type VerifiedToken,
  createDPoPProof,
  encrypt,
} from '../../types/index.js';

interface UserClaims extends JwtPayload {
  sub: string;
  role: 'admin' | 'user';
}

const key = new Uint8Array(32);
const runtime = new JwtRuntime({
  compatibility: 'production',
  key,
  sign: { algorithms: ['HS256'] },
  verify: { algorithms: ['HS256'] },
});

const token: string | object = await runtime.token<UserClaims>({ sub: 'u', role: 'admin' })
  .expiresIn('5m')
  .algorithm('HS256')
  .sign();

const value = await jwt.verify<UserClaims>(String(token), key, { algorithms: ['HS256'] });
value.role satisfies 'admin' | 'user';

const structured: VerifiedToken<UserClaims> = await jwt.verify<UserClaims>(String(token), key, {
  algorithms: ['HS256'],
  returnMetadata: true,
});
structured.payload.sub satisfies string;

new KeyRing([{ id: 'k1', material: key, algorithms: ['HS256'], status: 'primary' }]);
await encrypt({ ok: true }, key, { alg: 'dir' });
void createDPoPProof;
