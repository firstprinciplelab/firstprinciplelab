Improve this prompt for the creation of the jwt, the advanced sophisticated cli module (rawnode cli) for  rawnodemvc:"Develop and implement a **highly sophisticated, robust, scalable, flexible, and user-friendly cli module, the advanced sophisticated validator module for  rawnodemvc. The implementation must strictly adhering to the **Raw Node.js Core Philosophy**—** no third-party modules, only core Node.js APIs and vanilla JavaScript**.  The goal is for developers using RawNodeMVC framework to  be highly productive and efficient. Our Cli should be able to create models, routes, contollers, views, modules, run tests, etc. We want it to no only have the best features found in Laravel, AdonisJs, Django, Rail, etc for also surpass them and mitigate their shortcoming. Now it is import to know that RawNodeMVC is unique in its own ways.  For instance when it comes to routing, Rawnodemvc has 4 kinds of routing: HTTP routes, TCP routes, UDP routes, and websocket routes. When It comes to controllers there are 4 types of contollers: HTTP controllers, tCP controlles, UDP controllers, and Websocket controllers. And for the views, there are two type of views: normal views and mail views (for send emails) so that the receiver of the email can experience the mail template structures in their browers. So we want to be able to create each of these using our cli.  Here are just a few examples, but not limited to this: 

```bash
## Creating models 
rawnode make:model User ## just a modle 
rawnode make:model User ---controller=UserController  ## with controller
rawnode make:model User ---controller=UserController --type=http
ranwnode make:model User ---controller=UserController --type=http --views=index,create,update,show

rawnode make:model User -c UserController 
rawnode make:model User -c UserController --type=http
rawnode make:model User -c UserController -t http
ranwnode make:model User -c controller UserController -t http --views=index,create,update,show
rawnode make:model User --all 
rawnode make:model User -a  

## creating routes 
rawnode make:route users --type=tcp
rawnode make:route users -t tcp
rawnode make:route users --type=tcp --controller=UserController 
rawnode make:route users --type=tcp -c UserController 
rawnode make:route users -t tcp -c UserController 


rawnode make:module user-module ---interactive 
rawnode make:module user-module -i 

rawnode make:module user-module --mvc 
rawnode make:module user-module --mvc --interactive
```