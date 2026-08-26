
const Color = require('./submodules/color');
const ProgressBar = require('./submodules/progress-bar');

module.exports = Color;
module.exports.ProgressBar = ProgressBar;
module.exports.Color = Color;
module.exports.color = new Color();
module.exports.progressBar = new ProgressBar();
module.exports.colors = new Color();
module.exports.couleurs = new Color();
module.exports.couleur = new Color();

for(let key of Object.keys(new Color())) {
   if(!key.startsWith("_") && typeof new Color()[key] === "function") {
     module.exports[key] = new Color()[key];  // Create a new instance of the Color class and assign it to the new key in the module.exports object.
   }
}


