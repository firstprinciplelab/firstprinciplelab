'use strict';

import { badRequest } from '../errors.js';

export function parseRangeHeader(range, size = undefined) {
  if (!range) return null;
  let start;
  let end;
  let source = range;
  if (range && typeof range === 'object' && !Array.isArray(range)) {
    start = range.start == null ? undefined : Number(range.start);
    end = range.end == null ? undefined : Number(range.end);
    source = rangeToHeader({ start, end });
  } else {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(String(range).trim());
    if (!match) throw badRequest(`Invalid range header '${source}'`);
    start = match[1] === '' ? undefined : Number(match[1]);
    end = match[2] === '' ? undefined : Number(match[2]);
  }

  if (start !== undefined && (!Number.isSafeInteger(start) || start < 0)) {
    throw badRequest(`Invalid range start '${start}'`);
  }
  if (end !== undefined && (!Number.isSafeInteger(end) || end < 0)) {
    throw badRequest(`Invalid range end '${end}'`);
  }

  if (start === undefined && end === undefined) throw badRequest(`Invalid range header '${source}'`);

  if (size !== undefined && Number.isFinite(Number(size))) {
    const total = Number(size);
    if (start === undefined) {
      const suffix = end;
      start = Math.max(0, total - suffix);
      end = total - 1;
    } else if (end === undefined) {
      end = total - 1;
    }
    if (start > end || start >= total) {
      return { unsatisfiable: true, start, end, size: total };
    }
    end = Math.min(end, total - 1);
  }

  if (start !== undefined && end !== undefined && start > end) {
    throw badRequest(`Invalid range header '${source}'`);
  }

  return { start, end, size: size === undefined ? undefined : Number(size) };
}

export function rangeToHeader(range) {
  if (!range) return undefined;
  const start = range.start === undefined ? '' : String(range.start);
  const end = range.end === undefined ? '' : String(range.end);
  return `bytes=${start}-${end}`;
}


