import {
  LiveComponent,
  LiveViewRenderer,
  LiveViewFormatRegistry,
  normalizeLiveViewDescriptor,
  type LiveViewDescriptorInput,
  type LiveViewRenderResult,
  type LiveComponentRenderResult,
} from '../../types/live/index.js';

const descriptor: LiveViewDescriptorInput = {
  name: 'live.markdown-counter',
  format: 'markdown',
  trust: 'application',
  options: {
    toc: true,
    tocDepth: 3,
    components: true,
    tokens: true,
    title: 'Counter',
    pageModules: ['/assets/js/pages/docs.js'],
    sdspaRegions: ['#layout-menu'],
    morph: true,
  },
};

class MarkdownCounter extends LiveComponent {
  static view = descriptor;
}

const registry = new LiveViewFormatRegistry({ duplicatePolicy: 'error' });
const renderer = new LiveViewRenderer({ registry });
const normalized = normalizeLiveViewDescriptor(descriptor);
const component = new MarkdownCounter();
const result: Promise<LiveViewRenderResult> = renderer.render(component);
const runtimeResult = null as LiveComponentRenderResult | null;
void normalized;
void result;
void runtimeResult;
