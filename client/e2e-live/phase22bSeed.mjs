import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
export const PHOTOGRAPHY_ORIGIN = 'https://jwellery-frontend-azure.vercel.app';

export async function seedPhotography({ cwd, database, uri, directory }) {
  const backup = join(directory, 'phase22b-backup.json');
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    MONGODB_URI: uri,
    MONGODB_DB_NAME: database,
    CATALOGUE_MEDIA_ORIGINS: PHOTOGRAPHY_ORIGIN,
  };
  async function run(args) {
    await exec(process.execPath, args, { cwd, env });
  }
  // The caller constructs and validates a unique loopback test URI before invoking this helper.
  await run([
    'scripts/import-catalogue.mjs',
    '--apply',
    '--database',
    database,
    '--mode',
    'publish',
    '--confirm-owner-approval',
  ]);
  const command = 'scripts/update-product-media.mjs';
  await run([command, 'dry-run', '--backup', backup]);
  await run([command, 'apply', '--backup', backup]);
}
