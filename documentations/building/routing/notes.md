However, our documentation is somewhat deeply nested. But let me explain. 
Let's take the RawMongo module. Here is how it is structure.

1. http://localhost:3000/docs/1.x/rawmongo
   <!--- Introduction -->
   1. Introduction
   2. Quick Start 
   3. Overview
   <!---Modules -->
    4. Model (http://localhost:3000/docs/1.x/rawmongo/model)
    5. Collection (http://localhost:3000/docs/1.x/rawmongo/collection)
    6. Mongo (http://localhost:3000/docs/1.x/rawmongo/mongo)

2. http://localhost:3000/docs/1.x/rawmongo/model

  <!--- Introduction -->
   1. Introduction
   2. Quick Start
   3. Overview
   <!---Dig Deeper -->
   4. Anatomy
   5. Appendix
   6. Blueprints
   7. Choosing
   8. Configuration
   9. Edge Cases
   10. Error Handling
   11. Invariants
   12. Mental Model
   13. Observability
   14. Performance
   15. Proxy APIs
   16. Refactoring
   17. Relationships
   18. Security
   19. Testing 
   20. Traces



So you see ?  RawMongo (http://localhost:3000/docs/1.x/rawmongo) has it own page with its own sidebar and menus listing it introduction, quick start, overviews, and its modules (which are rawmongo submodule).  An then each of its modules (submodule) suchs Model (http://localhost:3000/docs/1.x/rawmongo/model) will have its own page, sidebar and menus listed such as functionalities, etc. which are the actual views/markdown (.md) file and content. 
