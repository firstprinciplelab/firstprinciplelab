'use strict';
const TRUE=new Set(['1','true','yes','on','enabled']);const FALSE=new Set(['0','false','no','off','disabled']);
function bool(name,fallback=false){const value=process.env[name];if(value==null||value==='')return fallback;const n=String(value).trim().toLowerCase();if(TRUE.has(n))return true;if(FALSE.has(n))return false;return fallback;}
function int(name,fallback,min=0){const value=Number(process.env[name]);return Number.isSafeInteger(value)&&value>=min?value:fallback;}
const environment=String(process.env.APP_ENV||process.env.NODE_ENV||'development').toLowerCase();const production=environment==='production'||environment==='prod';
export default Object.freeze({
  enabled:bool('CSS_ENABLED',true),profile:process.env.CSS_PROFILE||(production?'production':'enterprise'),rootSelector:process.env.CSS_ROOT_SELECTOR||':root',scopeAttribute:process.env.CSS_SCOPE_ATTRIBUTE||'data-rn-css-scope',layer:process.env.CSS_LAYER||'rawnode',
  tokens:Object.freeze({prefix:process.env.CSS_TOKEN_PREFIX||'rn',values:{}}),
  themes:Object.freeze({attribute:process.env.CSS_THEME_ATTRIBUTE||'data-rn-theme',default:process.env.CSS_DEFAULT_THEME||'default',values:{}}),
  compiler:Object.freeze({scope:bool('CSS_SCOPE',true),minify:bool('CSS_MINIFY',production),workers:Object.freeze({enabled:bool('CSS_WORKERS',production),size:int('CSS_WORKER_SIZE',1,1),thresholdBytes:int('CSS_WORKER_THRESHOLD_BYTES',64*1024,0),maxQueued:int('CSS_WORKER_MAX_QUEUED',128,1)})}),
  runtime:Object.freeze({structuralReactivity:bool('CSS_STRUCTURAL_REACTIVITY',!production),scheduler:process.env.CSS_SCHEDULER||'raf'}),
  ssr:Object.freeze({collect:bool('CSS_SSR_COLLECT',true),inlineCritical:bool('CSS_SSR_INLINE_CRITICAL',true)}),
  observability:Object.freeze({enabled:bool('CSS_METRICS',true),prefix:process.env.CSS_METRICS_PREFIX||'rawnode_css',historyLimit:int('CSS_METRICS_HISTORY',256)}),
  studio:Object.freeze({enabled:bool('CSS_STUDIO',!production)}),
  security:Object.freeze({rejectUnsafeSelectors:bool('CSS_REJECT_UNSAFE_SELECTORS',production),rejectDangerousUrls:bool('CSS_REJECT_DANGEROUS_URLS',production),allowGlobalEscape:bool('CSS_ALLOW_GLOBAL_ESCAPE',!production)}),
  limits:Object.freeze({maxSourceBytes:int('CSS_MAX_SOURCE_BYTES',production?1024*1024:2*1024*1024,1),maxSheets:int('CSS_MAX_SHEETS',production?5000:10000,1),maxRulesPerSheet:int('CSS_MAX_RULES_PER_SHEET',100000,1),maxTokens:int('CSS_MAX_TOKENS',100000,1),maxThemes:int('CSS_MAX_THEMES',1000,1),maxSelectorBytes:int('CSS_MAX_SELECTOR_BYTES',8192,1),maxVariableBytes:int('CSS_MAX_VARIABLE_BYTES',65536,1)})
});
