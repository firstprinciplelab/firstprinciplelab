'use strict';

import ViewLintReport
  from './ViewLintReport.js';

import ViewVariableContract
  from '../contracts/ViewVariableContract.js';

export class ViewStudioValidator {
  validate(
    registry,
    {
      sources = [],
      strict = false,
    } = {},
  ) {
    const issues = [];

    const sourceNames =
      new Set(
        sources.map(
          (entry) => entry.name,
        ),
      );

    for (
      const definition
      of registry.all()
    ) {
      if (
        definition.view
        && !sourceNames.has(
          definition.view,
        )
      ) {
        issues.push({
          code:
            'VIEW_DEFINITION_SOURCE_MISSING',

          severity:
            definition.kind === 'view'
            || definition.kind === 'layout'
            || definition.kind === 'component'
              ? 'error'
              : 'warning',

          definition:
            definition.id,

          view:
            definition.view,

          message:
            `View definition [${definition.id}] references missing view [${definition.view}].`,
        });
      }

      for (
        const [name, rule]
        of Object.entries(
          definition.variables
          || definition.props
          || {},
        )
      ) {
        try {
          new ViewVariableContract(
            name,
            rule,
          );
        } catch (error) {
          issues.push({
            code:
              'VIEW_VARIABLE_CONTRACT_INVALID',

            severity:
              'error',

            definition:
              definition.id,

            variable:
              name,

            message:
              error?.message
              || String(error),
          });
        }
      }

      if (
        strict
        && definition.security
          ?.allowInlineScripts
      ) {
        issues.push({
          code:
            'VIEW_INLINE_SCRIPT_POLICY',

          severity:
            'error',

          definition:
            definition.id,

          message:
            `Strict View definition [${definition.id}] permits inline scripts.`,
        });
      }
    }

    return new ViewLintReport(
      issues,
    );
  }
}

export default ViewStudioValidator;
