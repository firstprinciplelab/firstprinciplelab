'use strict';

export class ViewDefinitionAnalyzer {
  analyze(registry) {
    const issues = [];

    const viewOwners =
      new Map();

    for (
      const definition
      of registry.all()
    ) {
      if (definition.view) {
        const owners =
          viewOwners.get(
            definition.view,
          ) || [];

        owners.push(
          `${definition.kind}:${definition.id}`,
        );

        viewOwners.set(
          definition.view,
          owners,
        );
      }

      if (
        definition.kind === 'component'
        && !definition.view
      ) {
        issues.push({
          code:
            'VIEW_COMPONENT_SOURCE_MISSING',

          severity:
            'error',

          definition:
            definition.id,

          message:
            `View component [${definition.id}] has no view source.`,
        });
      }

      if (
        definition.kind === 'composer'
        && !definition.views?.length
      ) {
        issues.push({
          code:
            'VIEW_COMPOSER_TARGET_MISSING',

          severity:
            'error',

          definition:
            definition.id,

          message:
            `View composer [${definition.id}] has no target views.`,
        });
      }

      if (
        definition.kind === 'creator'
        && !definition.views?.length
      ) {
        issues.push({
          code:
            'VIEW_CREATOR_TARGET_MISSING',

          severity:
            'error',

          definition:
            definition.id,

          message:
            `View creator [${definition.id}] has no target views.`,
        });
      }

      if (
        definition.kind === 'universal-view'
      ) {
        for (
          const key
          of definition.publicStateKeys
          || []
        ) {
          if (
            /(?:secret|token|password|credential|private[_-]?key|api[_-]?key|session)/i
              .test(key)
          ) {
            issues.push({
              code:
                'VIEW_UNIVERSAL_SECRET_STATE',

              severity:
                'error',

              definition:
                definition.id,

              message:
                `Universal View [${definition.id}] exposes secret-like state key [${key}].`,
            });
          }
        }
      }
    }

    const collisions = [];

    for (
      const [
        view,
        owners,
      ]
      of viewOwners
    ) {
      if (owners.length > 1) {
        collisions.push({
          view,
          owners,
        });
      }
    }

    return {
      owners:
        Object.fromEntries(
          [...viewOwners]
            .sort(
              ([left], [right]) => (
                left.localeCompare(right)
              ),
            ),
        ),

      collisions,
      issues,
    };
  }
}

export default ViewDefinitionAnalyzer;
