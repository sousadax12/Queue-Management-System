/**
 * One-off: a membership (`members/{orgId}_{uid}`) for every account whose sign-in already has a
 * role claim, and the account's name on a site still called "Main site". Dry run unless --apply.
 *
 *   pnpm backfill:members                                              # emulator, dry run
 *   pnpm backfill:members --project santos-1b6f6 --production          # real project, dry run
 *   pnpm backfill:members --project santos-1b6f6 --production --apply
 *
 * A production project id needs --production. Credentials for a real project: the service
 * account JSON in FIREBASE_SERVICE_ACCOUNT, or a key file in GOOGLE_APPLICATION_CREDENTIALS.
 * Running it again changes nothing that is already there.
 */
import { parseArgs } from 'node:util';
import { backfillMembers, connect, describeTarget, resolveTarget } from '../src/admin/index.js';

const USAGE = 'Usage: backfill-members [--project <id> [--production]] [--apply]';

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      project: { type: 'string' },
      production: { type: 'boolean', default: false },
      apply: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  const target = resolveTarget({ project: values.project, allowProduction: values.production });
  console.log(
    `Target: ${describeTarget(target)}${values.apply ? '' : '  [DRY RUN, pass --apply to write]'}`,
  );
  const { db, auth, close } = connect(target);
  try {
    const report = await backfillMembers(auth, db, { apply: values.apply });
    for (const m of report.members) {
      console.log(
        `${m.action.padEnd(7)} members/${m.orgId ?? '-'}_${m.uid} ${m.email ?? '-'} ${m.role ?? '-'}${m.reason ? `  (${m.reason})` : ''}`,
      );
    }
    for (const s of report.sites) {
      console.log(
        `${s.action.padEnd(7)} sites/${s.siteId} "${s.from}" -> "${s.to}"${s.reason ? `  (${s.reason})` : ''}`,
      );
    }
    const count = (a: string) => report.members.filter((m) => m.action === a).length;
    console.log(
      `${report.members.length} role claims: ${count('create')} to create, ${count('exists')} already there, ${count('skip')} skipped. ${report.sites.filter((s) => s.action === 'rename').length} sites to rename. ${report.applied ? 'Written.' : 'Nothing written.'}`,
    );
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
    console.error(err);
    process.exitCode = 1;
  },
);
