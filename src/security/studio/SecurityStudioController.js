'use strict';

export class SecurityStudioController {
  constructor(studio) { this.studio = studio; }
  async index(req, res) { return respond(res, 200, await this.studio.snapshot(query(req))); }
  async posture(req, res) { this.studio.assertEnabled(); return respond(res, 200, await this.studio.security.posture({ ...query(req), refresh: true })); }
  async incident(req, res) { const id = parameter(req, 'id'); const value = await this.studio.incident(id); return value ? respond(res, 200, value) : respond(res, 404, { ok: false, error: { code: 'SECURITY_INCIDENT_NOT_FOUND' } }); }
  async acknowledge(req, res) { return respond(res, 200, await this.studio.acknowledgeIncident(parameter(req, 'id'), mutation(req))); }
  async contain(req, res) { return respond(res, 200, await this.studio.containIncident(parameter(req, 'id'), mutation(req))); }
  async resolve(req, res) { return respond(res, 200, await this.studio.resolveIncident(parameter(req, 'id'), mutation(req))); }
}
function query(req) { return req?.query || {}; }
function parameter(req, name) { return req?.params?.[name] || req?.parameters?.[name] || null; }
function mutation(req) { return { ...(req?.body || {}), token: req?.headers?.['x-security-studio-token'] || req?.body?.token || null, actor: req?.security?.actor || req?.user || null, context: req?.security || null }; }
function respond(res, status, body) { if (typeof res?.status === 'function') { const target = res.status(status); if (typeof target?.json === 'function') return target.json(body); if (typeof target?.send === 'function') return target.send(body); } if (typeof res?.writeHead === 'function') { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }); return res.end(JSON.stringify(body)); } return body; }
export default SecurityStudioController;
