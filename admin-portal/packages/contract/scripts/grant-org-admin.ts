/**
 * Make an existing account the admin of an existing org, so the portal shows its TVs ("Your
 * TVs") and boxes can pair into it. For an org set up by hand before the portal: see
 * docs/operator-accounts.md.
 *
 *   pnpm grant-org-admin --email owner@example.com --org <orgId> --site <siteId>          # emulator
 *   pnpm grant-org-admin --email owner@example.com --org <orgId> --site <siteId> --dry-run --project <id>
 *   pnpm grant-org-admin ... --project santos-1b6f6 --production
 *
 * Credentials for a real project: the service account JSON in FIREBASE_SERVICE_ACCOUNT,
 * or a key file in GOOGLE_APPLICATION_CREDENTIALS. Without --project it targets the Auth
 * and Firestore emulators.
 */
import { parseArgs } from 'node:util';
import {
  GrantError,
  connect,
  describeTarget,
  grantOrgAdmin,
  resolveTarget,
} from '../src/admin/index.js';

const USAGE = `Usage:
  grant-org-admin --email <email> --org <orgId> --site <siteId>
                  [--max-devices <n>] [--leave-org] [--dry-run]
                  [--project <id> [--production]] [--by <who>]

  --site         the site new boxes pair into; must belong to --org
  --max-devices  set the org's TV limit; an existing limit is left as it is when omitted
  --leave-org    allow an account that already works for another org; when it admins that
                 org, the org's TVs go back to their pairing screen
  --dry-run      validate and report, write nothing`;

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      org: { type: 'string' },
      site: { type: 'string' },
      'max-devices': { type: 'string' },
      'leave-org': { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      project: { type: 'string' },
      production: { type: 'boolean', default: false },
      by: { type: 'string', default: 'script:grant-org-admin' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  if (values.email === undefined || values.org === undefined || values.site === undefined) {
    console.error(USAGE);
    return 2;
  }
  const maxDevices =
    values['max-devices'] === undefined ? undefined : Number(values['max-devices']);
  if (maxDevices !== undefined && !Number.isInteger(maxDevices)) {
    console.error(`--max-devices must be a whole number\n\n${USAGE}`);
    return 2;
  }

  const target = resolveTarget({ project: values.project, allowProduction: values.production });
  console.log(
    `Target: ${
      target.kind === 'emulator'
        ? `Auth + Firestore emulators (project ${target.projectId})`
        : describeTarget(target)
    }`,
  );
  const { db, auth, close } = connect(target);
  try {
    const r = await grantOrgAdmin(auth, db, {
      email: values.email,
      org: values.org,
      site: values.site,
      maxDevices,
      leaveOrg: values['leave-org'],
      dryRun: values['dry-run'],
      by: values.by,
    });
    console.log(
      `${r.dryRun ? 'Dry run: would make' : 'Made'} ${r.email} (${r.uid}) orgAdmin of ${r.claims.org ?? ''}` +
        ` (was ${r.previousRole ?? 'no role'}${r.previousOrg ? ` of ${r.previousOrg}` : ''}).`,
    );
    for (const step of r.steps) console.log(`  ${r.dryRun ? 'would ' : ''}${step}`);
    if (r.dryRun) console.log('Nothing was written.');
    else console.log('A signed-in browser picks up the new role when it signs out and in again.');
    return 0;
  } finally {
    await close();
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    if (err instanceof GrantError) console.error(`Grant failed (${err.code}): ${err.message}`);
    else console.error(err);
    process.exitCode = 1;
  },
);
