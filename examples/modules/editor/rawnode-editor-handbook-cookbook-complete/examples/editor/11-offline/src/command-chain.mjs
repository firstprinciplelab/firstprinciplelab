'use strict';

import { EditorCommandChain } from 'rawnode/editor/client';

export async function runCommandChain(editor) {
  return new EditorCommandChain(editor)
    .focus('intro')
    .insertBlock('paragraph', { text: 'Created by a command chain.' })
    .toggleMark('bold', true)
    .save()
    .run();
}

export default runCommandChain;
