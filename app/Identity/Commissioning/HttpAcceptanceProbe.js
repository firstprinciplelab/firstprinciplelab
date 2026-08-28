'use strict';

import { performance } from 'node:perf_hooks';

function parseSetCookies(headers) {
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie();
  const value = headers.get('set-cookie');
  return value ? [value] : [];
}

function cookiePairs(setCookies) {
  return setCookies
    .map((value) => String(value).split(';', 1)[0])
    .filter(Boolean);
}

function hiddenInputs(html) {
  const values = {};
  const inputPattern = /<input\b[^>]*>/gi;

  for (const match of html.matchAll(inputPattern)) {
    const tag = match[0];
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1]?.toLowerCase();
    const name = /\bname\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    const value = /\bvalue\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] || '';

    if (type === 'hidden' && name) values[name] = value;
  }

  return values;
}

async function request(url, {
  method = 'GET',
  headers = {},
  body = null,
  timeoutMs = 15_000,
  redirect = 'manual',
} = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();

  try {
    return await fetch(url, {
      method,
      headers,
      body,
      redirect,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function redactedEmail(email) {
  return String(email || '').replace(/(^.).+(@.*$)/, '$1***$2');
}

export default class HttpAcceptanceProbe {
  constructor({
    baseUrl,
    email = process.env.FPL_COMMISSIONING_OWNER_EMAIL || '',
    password = process.env.FPL_COMMISSIONING_OWNER_PASSWORD || '',
    timeoutMs = 15_000,
    required = false,
  } = {}) {
    this.baseUrl = String(baseUrl || 'http://127.0.0.1:3000').replace(/\/+$/, '');
    this.email = email;
    this.password = password;
    this.timeoutMs = timeoutMs;
    this.required = required;
  }

  async run({ report }) {
    const started = performance.now();

    if (!this.email || !this.password) {
      return report.blocked(
        'http.authentication',
        'Browser-level authentication and workspace acceptance',
        'FPL_COMMISSIONING_OWNER_EMAIL and FPL_COMMISSIONING_OWNER_PASSWORD are required.',
        { baseUrl: this.baseUrl },
        this.required,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    const signIn = await request(`${this.baseUrl}/sign-in`, { timeoutMs: this.timeoutMs });
    const signInHtml = await signIn.text();
    const initialCookies = cookiePairs(parseSetCookies(signIn.headers));
    const fields = hiddenInputs(signInHtml);

    const form = new URLSearchParams({
      ...fields,
      email: this.email,
      password: this.password,
    });

    const login = await request(`${this.baseUrl}/sign-in`, {
      method: 'POST',
      timeoutMs: this.timeoutMs,
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        cookie: initialCookies.join('; '),
      },
      body: form,
    });

    const loginCookies = cookiePairs(parseSetCookies(login.headers));
    const cookies = [...new Set([...initialCookies, ...loginCookies])];
    const location = login.headers.get('location') || '';

    const workspace = await request(`${this.baseUrl}/workspace`, {
      timeoutMs: this.timeoutMs,
      headers: { cookie: cookies.join('; ') },
    });

    const anonymousWorkspace = await request(`${this.baseUrl}/workspace`, {
      timeoutMs: this.timeoutMs,
    });

    const evidence = {
      baseUrl: this.baseUrl,
      email: redactedEmail(this.email),
      signInStatus: signIn.status,
      loginStatus: login.status,
      loginLocation: location,
      sessionCookieRotated: loginCookies.length > 0,
      workspaceStatus: workspace.status,
      anonymousWorkspaceStatus: anonymousWorkspace.status,
      anonymousLocation: anonymousWorkspace.headers.get('location') || null,
    };

    const validLogin = [200, 302, 303].includes(login.status)
      && (location.includes('/workspace') || workspace.status === 200);

    const anonymousDenied = [301, 302, 303, 401, 403].includes(anonymousWorkspace.status);

    if (!validLogin || workspace.status !== 200 || !anonymousDenied) {
      return report.fail(
        'http.authentication',
        'Browser-level authentication and workspace acceptance',
        'The live sign-in, session rotation, or workspace authorization contract failed.',
        evidence,
        this.required,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    return report.pass(
      'http.authentication',
      'Browser-level authentication and workspace acceptance',
      'The live application authenticated the owner, established a session, authorized the workspace, and denied anonymous access.',
      evidence,
      this.required,
      Math.round((performance.now() - started) * 100) / 100,
    );
  }
}
