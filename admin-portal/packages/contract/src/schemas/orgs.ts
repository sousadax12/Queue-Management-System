import { z } from 'zod';
import {
  docIdSchema,
  nonNegativeIntSchema,
  optionalAuditFields,
  writeTimestampSchema,
} from './common.js';

/** `pending`: signed up while approval is on; its boxes cannot pair until a platform admin activates it. */
export const ORG_STATUSES = ['active', 'pending', 'suspended'] as const;

/** `orgs/{orgId}`: portal-only (C10). The TV never reads it. */
export const orgSchema = z.strictObject({
  name: z.string().min(1),
  status: z.enum(ORG_STATUSES),
  createdAt: writeTimestampSchema,
  /** Site that new boxes pair into (set at sign-up). Without it the org cannot pair boxes. */
  starterSiteId: docIdSchema.optional(),
  maxSites: nonNegativeIntSchema.optional(),
  maxDevices: nonNegativeIntSchema.optional(),
  maxMediaBytes: nonNegativeIntSchema.optional(),
  ...optionalAuditFields,
});
export type OrgDoc = z.infer<typeof orgSchema>;
