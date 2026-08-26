'use strict';

function detectCycles(graph) {
  const visiting = new Set();
  const visited = new Set();
  const cycles = [];

  function visit(
    node,
    path = [],
  ) {
    if (visiting.has(node)) {
      const start =
        path.indexOf(node);

      cycles.push([
        ...path.slice(start),
        node,
      ]);

      return;
    }

    if (visited.has(node)) {
      return;
    }

    visiting.add(node);

    for (
      const dependency
      of graph[node] || []
    ) {
      visit(
        dependency.target,
        [
          ...path,
          node,
        ],
      );
    }

    visiting.delete(node);
    visited.add(node);
  }

  for (
    const node
    of Object.keys(graph)
  ) {
    visit(node);
  }

  return cycles;
}

export class ViewDependencyAnalyzer {
  analyze({
    graph = {},
    sources = [],
  } = {}) {
    const known =
      new Set(
        sources.map(
          (entry) => entry.name,
        ),
      );

    const issues = [];

    for (
      const [
        owner,
        dependencies,
      ]
      of Object.entries(graph)
    ) {
      for (
        const dependency
        of dependencies
      ) {
        if (
          !known.has(
            dependency.target,
          )
        ) {
          issues.push({
            code:
              'VIEW_DEPENDENCY_MISSING',

            severity:
              'warning',

            view:
              owner,

            dependency:
              dependency.target,

            kind:
              dependency.kind,

            message:
              `View [${owner}] references missing [${dependency.target}].`,
          });
        }
      }
    }

    const cycles =
      detectCycles(graph);

    for (const cycle of cycles) {
      issues.push({
        code:
          'VIEW_DEPENDENCY_CYCLE',

        severity:
          'error',

        message:
          `View dependency cycle: ${cycle.join(' -> ')}.`,

        cycle,
      });
    }

    return {
      cycles,
      issues,
    };
  }
}

export default ViewDependencyAnalyzer;
