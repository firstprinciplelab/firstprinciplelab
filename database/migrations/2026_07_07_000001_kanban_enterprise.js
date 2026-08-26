// database/migrations/2026_07_07_000001_kanban_enterprise.js
'use strict';

import { syncKanbanEnterpriseIndexes } from '../indexes/kanban-enterprise.js';

export async function up() {
  await syncKanbanEnterpriseIndexes();
}

export async function down() {
  // RawMongo index dropping can be added here if your migration runner exposes
  // collection/dropIndex helpers. Keeping down() non-destructive protects data.
}

export default { up, down };
