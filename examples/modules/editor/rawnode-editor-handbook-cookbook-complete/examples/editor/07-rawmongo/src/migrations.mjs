'use strict';

import UpgradeEditorEnterprise from '../20260714000000_upgrade_editor_enterprise.js';

export function createEditorEnterpriseMigration() {
  return new UpgradeEditorEnterprise();
}

export default createEditorEnterpriseMigration;
