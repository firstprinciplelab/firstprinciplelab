'use strict';
import { signal, computed, effect, batch } from '#reactivity';
import domx from '#domx';
export function mountLocalPanel(root, RawNode) {
  const selectedTab=signal('overview'); const filter=signal(''); const visibleCount=computed(()=>filter().trim().length);
  const stop=effect(()=>{ root.querySelector('[data-selected-tab]')?.setAttribute('data-selected-tab',selectedTab()); root.querySelector('[data-filter-length]')?.replaceChildren?.(String(visibleCount())); });
  const onClick=(event)=>{const tab=event.target.closest?.('[data-tab]')?.getAttribute('data-tab');if(tab)batch(()=>selectedTab(tab));};
  root.addEventListener('click',onClick);
  const input=root.querySelector('[data-local-filter]'); const onInput=()=>{filter(input.value);RawNode.setLocalState(root,'filter',input.value);}; input?.addEventListener('input',onInput);
  domx?.(root);
  return ()=>{stop();root.removeEventListener('click',onClick);input?.removeEventListener('input',onInput);};
}
