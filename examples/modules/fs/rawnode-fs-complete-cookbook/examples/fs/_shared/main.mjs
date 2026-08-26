import { fileURLToPath } from 'node:url';
import path from 'node:path';

export function isMain(metaUrl) {
  const invoked = process.argv[1] ? path.resolve(process.argv[1]) : '';
  return invoked !== '' && fileURLToPath(metaUrl) === invoked;
}

export async function runMain(metaUrl, run) {
  if (!isMain(metaUrl)) return;
  try {
    const result = await run();
    if (result !== undefined) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${JSON.stringify({
      ok: false,
      error: {
        name: error?.name || 'Error',
        code: error?.code || null,
        message: error?.message || String(error),
        delivery: error?.delivery || null,
        committed: error?.committed === true,
      },
    }, null, 2)}\n`);
    process.exitCode = 1;
  }
}
