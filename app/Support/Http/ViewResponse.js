'use strict';

/**
 * Send an ordinary RawNode View HTML string.
 *
 * @param {object} res
 * @param {string} html
 * @param {Record<string, string>} headers
 */
export function sendViewHtml(res, html, headers = {}) {
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined && value !== null) {
      res.header(name, String(value));
    }
  }

  return res
    .header('Content-Type', 'text/html; charset=utf-8')
    .send(String(html ?? ''));
}

/**
 * Send a RawNode Universal View result.
 *
 * @param {object} res
 * @param {{
 *   html: string,
 *   headers?: Record<string, string>
 * }} result
 */
export function sendUniversalView(res, result) {
  if (!result || typeof result.html !== 'string') {
    throw new TypeError(
      'sendUniversalView() requires a Universal View render result.',
    );
  }

  for (const [name, value] of Object.entries(result.headers || {})) {
    if (value !== undefined && value !== null) {
      res.header(name, String(value));
    }
  }

  return res
    .header('Content-Type', 'text/html; charset=utf-8')
    .send(result.html);
}