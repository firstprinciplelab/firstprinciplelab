'use strict';
import { defineFacade } from '../Facade.js';
export const CodeHighlighter = defineFacade('CodeHighlighter', ['code-highlighter', 'highlighter'], { owner: 'code-highlighter', aliases: ['Highlighter'] });
export const Highlighter = CodeHighlighter;
export default CodeHighlighter;
