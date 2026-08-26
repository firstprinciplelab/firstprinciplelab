// Advanced Template Engine with Dynamic Content Blocks, Localization, and Personalization
class TemplateEngine {
    static render(template, data = {}) {
      if (!template || typeof template !== 'string') return template;
      // Process dynamic blocks: 
      // Syntax: {% dynamic blockName %} default content {% enddynamic %}
      // If data.dynamic[blockName] exists, it replaces the block.
      template = template.replace(/{%\s*dynamic\s+(\w+)\s*%}([\s\S]*?){%\s*enddynamic\s*%}/g, (match, blockName, defaultContent) => {
        if (data.dynamic && typeof data.dynamic[blockName] === 'string') {
          return data.dynamic[blockName];
        }
        return defaultContent;
      });
      // Process conditionals (simple truthy check)
      template = template.replace(/{%\s*if\s+(\w+)\s*%}([\s\S]*?){%\s*else\s*%}([\s\S]*?){%\s*endif\s*%}/g,
        (match, key, truthy, falsy) => data[key] ? truthy : falsy);
      template = template.replace(/{%\s*if\s+(\w+)\s*%}([\s\S]*?){%\s*endif\s*%}/g,
        (match, key, truthy) => data[key] ? truthy : '');
      // Process placeholders (e.g. {{username}})
      template = template.replace(/{{\s*(\w+)\s*}}/g, (match, key) => {
        return key in data ? data[key] : '';
      });
      return template;
    }
  }

  module.exports = TemplateEngine

