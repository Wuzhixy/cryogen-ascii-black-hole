const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const read = relative => fs.readFileSync(path.join(root,relative),'utf8');
const shaders = {};
for (const file of fs.readdirSync(path.join(root,'shaders'))) {
  shaders[path.basename(file,'.glsl')] = read('shaders/'+file);
}
function moduleURL(text) {
  return 'data:text/javascript;base64,'+Buffer.from(text).toString('base64');
}
const imports = {
  'three/core': moduleURL(read('vendor/three.core.js')),
  'three': moduleURL(read('vendor/three.module.js').replaceAll('./three.core.js','three/core')),
  'atlas': moduleURL(read('atlas.js').replaceAll('./vendor/three.module.js','three'))
};
const main = read('main.js').replace('./vendor/three.module.js','three').replace('./atlas.js','atlas')
  .replace(/    const response = await fetch[^]*?await response.text\(\);/,
    "    const fragmentShader = 'varying vec2 vUv;\\n' + shaders[name];");
const code = '<!-- '+read('vendor/LICENSE')+' -->\n'+
  '<script type="importmap">'+JSON.stringify({imports})+'</script>\n'+
  '<script type="module">\nconst shaders = '+JSON.stringify(shaders)+';\n'+main+'\n</script>';
const html = read('index.html').replace('<link rel="stylesheet" href="style.css">','<style>'+read('style.css')+'</style>')
  .replace('<script type="module" src="main.js"></script>',()=>code);
if (html.includes('await fetch(')) throw Error('Unresolved shader fetch');
fs.writeFileSync(path.resolve(__dirname,'../CRYOGEN.html'),html);
