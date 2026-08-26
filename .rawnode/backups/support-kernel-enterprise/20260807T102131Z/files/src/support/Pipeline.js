export class Pipeline {
  constructor(container) {
    this.container = container;
    this.passable = null;
    this.pipes = [];
    this.method = 'handle';
  }

  /**
   * Set the object being sent through the pipeline (e.g., the Request).
   */
  send(passable) {
    this.passable = passable;
    return this;
  }

  /**
   * Set the array of pipes (middleware).
   * Can be class names, class constructors, or closures.
   */
  through(pipes) {
    this.pipes = pipes;
    return this;
  }

  /**
   * Run the pipeline with a final destination callback.
   * @param {Function} destination - The core logic (Controller action)
   */
  async then(destination) {
    // We build the stack from inside out:
    // Destination <- Middleware N <- ... <- Middleware 1
    
    const pipeline = this.pipes.reduceRight((nextLayer, pipe) => {
      return async (passable) => {
        // 1. Resolve the pipe
        let pipeInstance = pipe;
        
        if (typeof pipe === 'string') {
          // Resolve string alias or class name from DI Container
          pipeInstance = this.container.resolve(pipe);
        } else if (typeof pipe === 'function' && pipe.prototype && pipe.prototype.handle) {
           // It's a class constructor, resolve it to get dependencies
           pipeInstance = this.container.resolve(pipe);
        }

        // 2. Determine the callable mechanism
        // Case A: It's a Class with a handle method
        if (typeof pipeInstance[this.method] === 'function') {
          return pipeInstance[this.method](passable, nextLayer);
        }
        
        // Case B: It's a simple Closure function (req, next) => ...
        if (typeof pipeInstance === 'function') {
          return pipeInstance(passable, nextLayer);
        }
        
        throw new Error(`Pipeline: Invalid pipe type. Middleware must be a closure or class with ${this.method} method.`);
      };
    }, destination); // Initial value is the destination function

    // Execute the full stack
    return pipeline(this.passable);
  }
}