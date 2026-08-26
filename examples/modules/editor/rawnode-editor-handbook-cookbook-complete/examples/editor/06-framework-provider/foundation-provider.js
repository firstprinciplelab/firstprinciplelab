'use strict';

import EditorServiceProvider from '#providers/EditorServiceProvider.js';

/**
 * Register this class in the application's Foundation provider list.
 * The Foundation provider composes the module provider, validates EDITOR_* values,
 * performs dependency/readiness checks, and owns rollback and shutdown policy.
 */
export class ApplicationEditorProvider extends EditorServiceProvider {}

export default ApplicationEditorProvider;
