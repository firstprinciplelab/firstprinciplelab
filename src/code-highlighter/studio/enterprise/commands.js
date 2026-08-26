'use strict';

import { resolve } from './support.js';

export const CODE_HIGHLIGHTER_ENTERPRISE_COMMAND_SPECS = Object.freeze([
  {
    "signature": "make:highlighter-component {name} {--dry-run} {--diff} {--force} {--json}",
    "description": "Generate a transactional code component.",
    "boot": "none"
  },
  {
    "signature": "make:highlighter-preset {name} {--dry-run} {--diff} {--force} {--json}",
    "description": "Generate a transactional code preset.",
    "boot": "none"
  },
  {
    "signature": "make:highlighter-plugin {name} {--dry-run} {--diff} {--force} {--json}",
    "description": "Generate a transactional highlighter plugin.",
    "boot": "none"
  },
  {
    "signature": "make:highlighter-renderer {name} {--dry-run} {--diff} {--force} {--json}",
    "description": "Generate a transactional renderer.",
    "boot": "none"
  },
  {
    "signature": "make:highlighter-story {name} {--dry-run} {--diff} {--force} {--json}",
    "description": "Generate a deterministic code story.",
    "boot": "none"
  },
  {
    "signature": "make:highlighter-fixture {name} {--dry-run} {--diff} {--force} {--json}",
    "description": "Generate a highlighter fixture.",
    "boot": "none"
  },
  {
    "signature": "make:highlighter-test {name} {--dry-run} {--diff} {--force} {--json}",
    "description": "Generate a highlighter regression test.",
    "boot": "none"
  },
  {
    "signature": "make:highlighter-feature {name} {--dry-run} {--diff} {--force} {--json}",
    "description": "Generate a complete language/theme/component feature.",
    "boot": "none"
  },
  {
    "signature": "highlighter:language:list {--json}",
    "description": "List languages through the Studio contract.",
    "boot": "application"
  },
  {
    "signature": "highlighter:language:show {id}",
    "description": "Show one language contract.",
    "boot": "application"
  },
  {
    "signature": "highlighter:language:detect {--source=} {--filename=}",
    "description": "Detect a language from bounded source.",
    "boot": "application"
  },
  {
    "signature": "highlighter:language:inspect {id} {--source=}",
    "description": "Inspect token output and conservation.",
    "boot": "application"
  },
  {
    "signature": "highlighter:language:validate {id}",
    "description": "Validate a language grammar.",
    "boot": "application"
  },
  {
    "signature": "highlighter:language:fuzz {id} {--cases=1000}",
    "description": "Fuzz a language with bounded deterministic cases.",
    "boot": "application"
  },
  {
    "signature": "highlighter:language:coverage",
    "description": "Report grammar and alias coverage.",
    "boot": "application"
  },
  {
    "signature": "highlighter:language:benchmark {id} {--iterations=1000}",
    "description": "Benchmark one language.",
    "boot": "application"
  },
  {
    "signature": "highlighter:language:aliases",
    "description": "List canonical language aliases.",
    "boot": "application"
  },
  {
    "signature": "highlighter:theme:list {--json}",
    "description": "List themes through the Studio contract.",
    "boot": "application"
  },
  {
    "signature": "highlighter:theme:show {id}",
    "description": "Show a normalized theme.",
    "boot": "application"
  },
  {
    "signature": "highlighter:theme:export {id}",
    "description": "Export a registered theme contract.",
    "boot": "application"
  },
  {
    "signature": "highlighter:theme:matrix",
    "description": "Build the language/theme validation matrix.",
    "boot": "application"
  },
  {
    "signature": "highlighter:theme:diff {left} {right}",
    "description": "Compare two normalized themes.",
    "boot": "application"
  },
  {
    "signature": "highlighter:theme:coverage",
    "description": "Report theme scheme and token-scope coverage.",
    "boot": "application"
  },
  {
    "signature": "highlighter:component:list",
    "description": "List code component definitions.",
    "boot": "application"
  },
  {
    "signature": "highlighter:component:show {id}",
    "description": "Show one code component definition.",
    "boot": "application"
  },
  {
    "signature": "highlighter:component:render {id} {--source=} {--language=} {--theme=}",
    "description": "Render one component contract.",
    "boot": "application"
  },
  {
    "signature": "highlighter:component:validate {id}",
    "description": "Validate one component contract.",
    "boot": "application"
  },
  {
    "signature": "highlighter:component:accessibility {id}",
    "description": "Audit one component accessibility contract.",
    "boot": "application"
  },
  {
    "signature": "highlighter:component:story {id}",
    "description": "Show stories for one component.",
    "boot": "application"
  },
  {
    "signature": "highlighter:component:snapshot {id}",
    "description": "Build a deterministic component snapshot.",
    "boot": "application"
  },
  {
    "signature": "highlighter:preset:list",
    "description": "List highlighter presets.",
    "boot": "application"
  },
  {
    "signature": "highlighter:preset:show {id}",
    "description": "Show one highlighter preset.",
    "boot": "application"
  },
  {
    "signature": "highlighter:preset:render {id} {--source=} {--language=}",
    "description": "Render source through a preset.",
    "boot": "application"
  },
  {
    "signature": "highlighter:preset:validate {id}",
    "description": "Validate one highlighter preset.",
    "boot": "application"
  },
  {
    "signature": "highlighter:markdown:doctor",
    "description": "Diagnose Markdown code integration.",
    "boot": "application"
  },
  {
    "signature": "highlighter:markdown:scan {file?} {--source=}",
    "description": "Scan Markdown code fences.",
    "boot": "application"
  },
  {
    "signature": "highlighter:markdown:compile {--source=} {--language=} {--metadata=}",
    "description": "Compile Markdown metadata into a code contract.",
    "boot": "application"
  },
  {
    "signature": "highlighter:markdown:preview {--source=} {--language=} {--metadata=}",
    "description": "Preview a Markdown code contract.",
    "boot": "application"
  },
  {
    "signature": "highlighter:markdown:parity {file?} {--source=}",
    "description": "Verify Markdown/View code parity.",
    "boot": "application"
  },
  {
    "signature": "highlighter:markdown:fences",
    "description": "List supported first-class fence components.",
    "boot": "application"
  },
  {
    "signature": "highlighter:view:doctor",
    "description": "Diagnose View integration.",
    "boot": "application"
  },
  {
    "signature": "highlighter:editor:doctor",
    "description": "Diagnose Editor integration.",
    "boot": "application"
  },
  {
    "signature": "highlighter:live:doctor",
    "description": "Diagnose Live integration.",
    "boot": "application"
  },
  {
    "signature": "highlighter:sdspa:doctor",
    "description": "Diagnose SDSPA integration.",
    "boot": "application"
  },
  {
    "signature": "highlighter:events:doctor",
    "description": "Diagnose Events integration.",
    "boot": "application"
  },
  {
    "signature": "highlighter:importmap:doctor",
    "description": "Diagnose browser import-map integration.",
    "boot": "application"
  },
  {
    "signature": "highlighter:ssr:inspect {--source=} {--language=}",
    "description": "Inspect SSR metadata.",
    "boot": "application"
  },
  {
    "signature": "highlighter:ssr:parity {--source=} {--language=}",
    "description": "Verify SSR/browser structural parity.",
    "boot": "application"
  },
  {
    "signature": "highlighter:ssr:metadata {--source=} {--language=}",
    "description": "Inspect SSR source and option hashes.",
    "boot": "application"
  },
  {
    "signature": "highlighter:ssr:security {--source=} {--language=}",
    "description": "Verify SSR HTML security and source escaping.",
    "boot": "application"
  },
  {
    "signature": "highlighter:worker:status",
    "description": "Inspect server and browser worker policy.",
    "boot": "application"
  },
  {
    "signature": "highlighter:worker:benchmark {--language=} {--iterations=1000}",
    "description": "Benchmark bounded worker-oriented highlighting.",
    "boot": "application"
  },
  {
    "signature": "highlighter:worker:stress {--iterations=1000}",
    "description": "Stress bounded highlighting queues.",
    "boot": "application"
  },
  {
    "signature": "highlighter:cache:status",
    "description": "Inspect highlighter cache state.",
    "boot": "application"
  },
  {
    "signature": "highlighter:cache:clear",
    "description": "Clear highlighter caches.",
    "boot": "application"
  },
  {
    "signature": "highlighter:cache:warm {--source=} {--language=}",
    "description": "Warm a deterministic highlighter cache entry.",
    "boot": "application"
  },
  {
    "signature": "highlighter:performance:budget {--source=} {--language=} {--iterations=100} {--budget=25}",
    "description": "Enforce a per-operation performance budget.",
    "boot": "application"
  },
  {
    "signature": "highlighter:performance:report {--language=} {--iterations=1000}",
    "description": "Build a highlighter performance report.",
    "boot": "application"
  },
  {
    "signature": "highlighter:manifest:build {--write}",
    "description": "Compile the deterministic source-free manifest.",
    "boot": "application"
  },
  {
    "signature": "highlighter:manifest:verify {--required} {--compare-current}",
    "description": "Verify the stored highlighter manifest.",
    "boot": "application"
  },
  {
    "signature": "highlighter:manifest:diff",
    "description": "Compare stored and current manifests.",
    "boot": "application"
  },
  {
    "signature": "highlighter:manifest:fingerprint",
    "description": "Print the current manifest fingerprint.",
    "boot": "application"
  },
  {
    "signature": "highlighter:release:gate",
    "description": "Evaluate the highlighter release gate.",
    "boot": "application"
  },
  {
    "signature": "highlighter:release:report",
    "description": "Build a complete release report.",
    "boot": "application"
  },
  {
    "signature": "highlighter:studio:doctor",
    "description": "Diagnose Studio contracts and integrations.",
    "boot": "application"
  },
  {
    "signature": "highlighter:studio:snapshot",
    "description": "Build the Studio snapshot.",
    "boot": "application"
  },
  {
    "signature": "highlighter:studio:export",
    "description": "Export a source-free Studio snapshot.",
    "boot": "application"
  },
  {
    "signature": "highlighter:studio:routes",
    "description": "Inspect listener ownership and route policy.",
    "boot": "application"
  },
  {
    "signature": "highlighter:studio:serve {--host=} {--port=} {--token=} {--allow-remote}",
    "description": "Start the read-only loopback Highlighter Studio.",
    "boot": "application"
  },
  {
    "signature": "highlighter:theme:security {id?}",
    "description": "Audit theme CSS and behavior-bearing declarations.",
    "boot": "application"
  }
]);

function parameters(signature) {
  return [...String(signature).matchAll(/\{([^{}]+)\}/g)]
    .map((match) => match[1])
    .filter((value) => !value.startsWith('--'))
    .map((value) => value.replace(/[?=].*$/, ''));
}

function normalizeInvocation(signature, values) {
  if (values.length === 1 && values[0] && typeof values[0] === 'object' && (values[0].options || values[0].arguments || values[0].args)) {
    return { arguments: values[0].arguments || values[0].args || {}, options: values[0].options || values[0] };
  }
  const names=parameters(signature); const args=Object.create(null); const options=Object.create(null);
  let supplied=[...values];
  if (supplied.length && supplied.at(-1) && typeof supplied.at(-1)==='object' && !Array.isArray(supplied.at(-1))) Object.assign(options,supplied.pop());
  names.forEach((name,index)=>{if(supplied[index]!==undefined)args[name]=supplied[index];});
  return {arguments:args,options};
}

export function createCodeHighlighterEnterpriseCommandClasses() {
  return CODE_HIGHLIGHTER_ENTERPRISE_COMMAND_SPECS.map((spec,index) => {
    return class CodeHighlighterEnterpriseCommand {
      static commandIndex=index;
      signature=spec.signature;
      description=spec.description;
      aliases=[];
      examples=[];
      boot=spec.boot;
      bootProfile=spec.boot;
      processMode=spec.signature.startsWith('highlighter:studio:serve')?'long-running':'finite';
      destructive=spec.signature.startsWith('highlighter:cache:clear');
      remoteAllowed=!spec.signature.startsWith('highlighter:studio:serve');
      allowTransportStart=spec.signature.startsWith('highlighter:studio:serve');
      allowTransportAutoStart=false;
      allowBackgroundStart=spec.signature.startsWith('highlighter:studio:serve');
      allowBackgroundAutoStart=false;
      constructor(app,studio=null){this.app=app;this.studio=studio;}
      async handle(...values){const guard=resolve(this.app,'console.transport-guard')||resolve(this.app,'console.transport.guard');const context={signal:values.find((value)=>value?.signal)?.signal||null,assertTransportStartAllowed:()=>{guard?.assertAllowed?.('highlighter:studio:serve');guard?.assertTransportStartAllowed?.('highlighter:studio:serve');}};return this.studio.execute(this.signature.split(/\s+/)[0],normalizeInvocation(this.signature,values),context);}
      async execute(...values){return this.handle(...values);}
    };
  });
}
