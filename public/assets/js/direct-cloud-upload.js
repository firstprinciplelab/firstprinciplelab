'use strict';

export async function uploadImageDirectly(file) {
  const preflight = await fetch('/api/uploads/images/presign', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'accept': 'application/json',
    },
    body: JSON.stringify({
      originalName: file.name,
      contentType: file.type || 'application/octet-stream',
      size: file.size,
    }),
  });

  const signed = await preflight.json();

  if (!preflight.ok) {
    throw new Error(signed.message || signed.error || 'Could not create upload URL.');
  }

  const upload = await fetch(signed.url, {
    method: signed.method || 'PUT',
    headers: signed.headers || {
      'content-type': file.type || 'application/octet-stream',
    },
    body: file,
  });

  if (!upload.ok) {
    throw new Error(`Cloud upload failed with HTTP ${upload.status}.`);
  }

  const confirm = await fetch('/api/uploads/images/confirm', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'accept': 'application/json',
    },
    body: JSON.stringify({
      uri: signed.uri,
      originalName: file.name,
      contentType: file.type,
      size: file.size,
    }),
  });

  const result = await confirm.json();

  if (!confirm.ok) {
    throw new Error(result.message || result.error || 'Upload confirmation failed.');
  }

  return result;
}