export class AuthenticateMediaUser {
  async handle(req, _res, next) {
    if (!req?.user) throw Object.assign(new Error('Unauthenticated.'), { code: 'AUTH_UNAUTHENTICATED', status: 401 });
    return next();
  }
}
export default AuthenticateMediaUser;
