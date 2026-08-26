export class AuthorizeMediaUpload {
  async handle(req, _res, next) {
    const allowed = await Promise.resolve(req?.access?.allows?.(req.user, 'media.upload') ?? req?.user?.abilities?.includes?.('media.upload'));
    if (!allowed) throw Object.assign(new Error('Media upload is forbidden.'), { code: 'ACCESS_DENIED', status: 403 });
    return next();
  }
}
export default AuthorizeMediaUpload;
