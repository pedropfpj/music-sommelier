// Execute the real app functions and lazily initialized state without browser boot effects.
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const acorn=require(require.resolve('acorn',{paths:[require.resolve('terser')]}));
const source=await readFile(new URL('../app.js', import.meta.url),'utf8');
const universalSource=await readFile(new URL('../universal-music.js', import.meta.url),'utf8');
const webGenresSource=await readFile(new URL('../web-genres.js', import.meta.url),'utf8').catch(error=>{if(error.code==='ENOENT')return '';throw error;});
// Reuse declarations across catalog replays, never the mutable VM or its globals.
let compiled;
function compileDeclarations(sourceText) {
  const tree = acorn.parse(sourceText, {ecmaVersion: 'latest', sourceType: 'script'});
  const functions = [], variables = [];
  for (const node of tree.body) {
    if (node.type === 'FunctionDeclaration') functions.push(sourceText.slice(node.start, node.end));
    if (node.type !== 'VariableDeclaration') continue;
    for (const {id, init} of node.declarations) {
      if (id.type === 'Identifier') variables.push([id.name, init && '(' + sourceText.slice(init.start, init.end) + ')']);
    }
  }
  return {sourceText, functions: new vm.Script(functions.join('\n')), variables};
}
export function createAppRuntimeTestContext(sourceText = source) {
if (compiled?.sourceText !== sourceText) compiled = compileDeclarations(sourceText);
const ctx={console,URL,URLSearchParams,setTimeout,clearTimeout,performance,Map,Set,
 document:{getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],documentElement:{dataset:{},classList:{contains:()=>false}}},
 window:{location:{origin:'http://localhost',hostname:'localhost',search:''},matchMedia:()=>({matches:false})},
 localStorage:{getItem:()=>null,setItem(){}}, navigator:{language:'pt-BR'}};
vm.createContext(ctx);
vm.runInContext(universalSource,ctx);
if(webGenresSource)vm.runInContext(webGenresSource,ctx);
compiled.functions.runInContext(ctx);
for(const [name, expression] of compiled.variables){
  if(Object.hasOwn(ctx,name))continue;
  Object.defineProperty(ctx,name,{configurable:true,get(){const value=expression?vm.runInContext(expression,ctx):undefined;Object.defineProperty(ctx,name,{value,writable:true,configurable:true});return value;},set(value){Object.defineProperty(ctx,name,{value,writable:true,configurable:true});}});
}

return ctx;
}
