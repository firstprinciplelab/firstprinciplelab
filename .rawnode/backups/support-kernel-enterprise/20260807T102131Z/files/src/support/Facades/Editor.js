import { Facade, createFacade } from '../Facade.js';

class EditorFacade extends Facade {
  static getAccessor() {
    return 'editor';
  }
}

export const Editor = createFacade(EditorFacade);
export default Editor;