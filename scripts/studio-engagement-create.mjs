#!/usr/bin/env node
'use strict';

import { getFirstPrincipleLabStudio } from '../app/Studio/Runtime/StudioRuntime.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, item, index, values) => {
  if (!item.startsWith('--')) return pairs;
  const key = item.slice(2);
  const next = values[index + 1];
  pairs.push([key, next && !next.startsWith('--') ? next : 'true']);
  return pairs;
}, []));

if (!args.title || !args.clientOrganization) {
  console.error('Usage: node scripts/studio-engagement-create.mjs --title "..." --clientOrganization "..."');
  process.exit(2);
}

const runtime = await getFirstPrincipleLabStudio();
const actor = {
  id: args.actor || 'institution-owner',
  authenticated: true,
  organizationId: args.organization || runtime.config.institutionOrganizationId,
  sessionId: 'operator-script',
  roles: ['institution.owner'],
  permissions: [],
};
const engagement = await runtime.engagementService.createEngagement({
  title: args.title,
  summary: args.summary || '',
  inquiry: args.inquiry || args.summary || '',
  clientOrganizationId: args.clientOrganization,
}, actor);
console.log(JSON.stringify(engagement, null, 2));
