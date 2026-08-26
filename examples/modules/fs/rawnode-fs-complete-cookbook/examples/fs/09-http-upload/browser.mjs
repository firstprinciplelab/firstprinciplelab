const form = document.querySelector('#media-upload');
const input = document.querySelector('#media-file');
const output = document.querySelector('#media-result');
form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const file = input.files?.[0];
  if (!file) return;
  const response = await fetch(`/media/${encodeURIComponent(file.name)}`, {
    method: 'POST', body: file,
    headers: { authorization: 'Bearer media-test-token', 'x-media-ability': 'fs.write', 'content-type': file.type, 'content-length': String(file.size) },
  });
  const payload = await response.json();
  output.textContent = payload.ok ? payload.url : payload.error.message;
});
