'use strict';

export class ViewStoryLoader {
  constructor(registry) {
    this.registry = registry;
  }

  all(subject = null) {
    const stories =
      this.registry.all('story');

    return (
      subject
        ? stories.filter(
            (entry) => (
              entry.subject === subject
            ),
          )
        : stories
    );
  }

  get(id) {
    return this.registry.get(
      id,
      'story',
    );
  }

  require(id) {
    return this.registry.require(
      id,
      'story',
    );
  }
}

export default ViewStoryLoader;
