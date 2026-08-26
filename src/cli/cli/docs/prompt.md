"Develop and implement a highly sophisticated, robust, scalable, flexible, and developer-friendly CLI module (RawNode CLI) for RawNodeMVC. This CLI tool must strictly adhere to the Raw Node.js Core Philosophy by using only core Node.js APIs and vanilla JavaScript—no third-party modules allowed. The goal is to empower developers with a powerful command-line interface that maximizes productivity and efficiency within the RawNodeMVC framework.

The CLI should support a comprehensive set of commands for generating key application components, including models, routes, controllers, views, modules, and running tests. It must incorporate and surpass the best features found in CLI tools from frameworks like Laravel, AdonisJS, Django, and Rails, while addressing their limitations. Importantly, the CLI must cater to RawNodeMVC’s unique architecture, including:

- **Routing:** Support for HTTP, TCP, UDP, and WebSocket routes.
- **Controllers:** Generation of HTTP, TCP, UDP, and WebSocket controllers.
- **Views:** Creation of both standard views and mail views for email templates.

Examples of desired command formats include:

```bash
# Creating models with optional controllers and views
rawnode make:model User
rawnode make:model User --controller=UserController
rawnode make:model User --controller=UserController --type=http
rawnode make:model User --controller=UserController --type=http --views=index,create,update,show
rawnode make:model User --all

# Creating routes with specified types and controllers
rawnode make:route users --type=tcp
rawnode make:route users --type=tcp --controller=UserController

# Creating modules interactively and with full MVC scaffolding
rawnode make:module user-module --interactive
rawnode make:module user-module --mvc --interactive
```

Your implementation should ensure that the CLI is intuitive, flexible, maintainable, production-ready, and sets a new standard in developer experience for RawNodeMVC."