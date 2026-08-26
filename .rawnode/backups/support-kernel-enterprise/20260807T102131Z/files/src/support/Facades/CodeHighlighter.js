'use strict';
import { Facade, createFacade } from '../Facade.js';
class CodeHighlighterFacade extends Facade { static getAccessor() { return 'code-highlighter'; } }
export const CodeHighlighter = createFacade(CodeHighlighterFacade);
export const Highlighter = CodeHighlighter;
export default CodeHighlighter;
