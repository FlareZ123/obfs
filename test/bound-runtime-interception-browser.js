'use strict';

const assert=require('node:assert/strict');
const http=require('node:http');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {obfuscateFiles}=require('../src/core');

const runChromium=promisify(execFile);

/** @returns {string} */
function bootstrap(){
  return [
    'const captured=[];',
    'const nativeBind=Function.prototype.bind;',
    'try{',
    '  Function.prototype.bind=function(...args){',
    '    captured.push(this);',
    '    return Reflect.apply(nativeBind,this,args);',
    '  };',
    '  const app=await import("./entry.mjs");',
    '  Function.prototype.bind=nativeBind;',
    '  const sources=captured.filter(fn=>typeof fn==="function")',
    '    .map(fn=>Function.prototype.toString.call(fn))',
    '    .filter(text=>text.includes("privateRead(")||text.includes("owner.")||/_p[0-9a-f]{10}/u.test(text));',
    '  const answer={value:app.hot(4,6),boundSource:app.hot.toString(),sources};',
    '  const pre=document.createElement("pre");',
    '  pre.id="result";pre.textContent=btoa(JSON.stringify(answer));',
    '  document.body.appendChild(pre);',
    '}catch(error){',
    '  Function.prototype.bind=nativeBind;',
    '  const pre=document.createElement("pre");pre.id="failure";',
    '  pre.textContent=String(error.stack||error);document.body.appendChild(pre);',
    '}'
  ].join('\n');
}

/**
 * Check a browser that actually runs the emitted ESM code under a host that
 * pre-instruments a native method, without modifying the emitted module.
 * @returns {Promise<{browser:string,directRefusedKeys:number,wrappedPrivateKeys:number,directCapturedFunctions:number,wrappedCapturedFunctions:number}>}
 */
async function main(){
  const directSource='const owner={secretField:7,otherField:11};'+
    'const internal=(privateFirst,privateSecond)=>{'+
    'return ((privateFirst+owner.secretField)^owner.otherField)+privateSecond;};'+
    'export const hot=internal.bind(null);';
  const direct=obfuscateFiles([{path:'entry.mjs',sourceType:'module',code:directSource}],{
    mode:'coo',closedWorld:true,seed:'hostile-browser-bind-direct-target',
    properties:true,identifiers:false,strings:false
  });
  assert.equal(direct.files[0].metrics.properties,0,
    'the direct bound target is source-observable and must be refused');
  assert.equal(direct.files[0].code,directSource);

  // Bind only the source-stable public wrapper; never bind or export privateRead.
  const wrappedSource='const owner={secretField:7,otherField:11};'+
    'const privateRead=(privateFirst,privateSecond)=>{'+
    'return ((privateFirst+owner.secretField)^owner.otherField)+privateSecond;};'+
    'function internal(privateFirst,privateSecond){return privateRead(privateFirst,privateSecond);}'+
    'export const hot=internal.bind(null);';
  const wrapped=obfuscateFiles([{path:'entry.mjs',sourceType:'module',code:wrappedSource}],{
    mode:'coo',closedWorld:true,seed:'hostile-browser-bind-source-stable-wrapper',
    properties:true,identifiers:false,strings:false
  });
  assert.equal(wrapped.files[0].metrics.properties,2);
  const wrappedCode=/** @type {string} */ (wrapped.files[0].code);
  assert.doesNotMatch(wrappedCode,/secretField|otherField/u);
  assert.match(wrappedCode,/_p[0-9a-f]{10}/u);

  const variants=new Map();
  for(const [name,code] of [
    ['direct-native',directSource],
    ['direct-protected',/** @type {string} */ (direct.files[0].code)],
    ['wrapped-native',wrappedSource],
    ['wrapped-protected',wrappedCode]
  ]){
    variants.set('/'+name+'/entry.mjs',code);
    variants.set('/'+name+'/bootstrap.mjs',bootstrap());
    variants.set('/'+name+'/index.html',
      '<!doctype html><html><body><script type="module" src="./bootstrap.mjs"></script></body></html>');
  }
  const server=http.createServer((request,response)=>{
    const name=new URL(request.url??'/','http://127.0.0.1').pathname;
    const body=variants.get(name);
    if(body===undefined){response.writeHead(404).end();return;}
    response.writeHead(200,{
      'content-type':name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',
      'cache-control':'no-store',
      'content-security-policy':"default-src 'none'; script-src 'self'; connect-src 'self'"
    });
    response.end(body);
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',()=>resolve(undefined));
  });
  try{
    const address=server.address();
    if(!address||typeof address==='string')throw new Error('No browser test port');
    const origin='http://127.0.0.1:'+address.port;
    /** @type {Array<{value:number,boundSource:string,sources:string[]}>} */
    const observations=[];
    for(const variant of ['direct-native','direct-protected','wrapped-native','wrapped-protected']){
      const {stdout}=await runChromium(process.env.CHROMIUM_BIN??'google-chrome',[
        '--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',
        '--no-first-run','--virtual-time-budget=8000','--dump-dom',
        origin+'/'+variant+'/index.html'
      ],{timeout:45000,maxBuffer:5*1024*1024,encoding:'utf8'});
      const token=stdout.match(/<pre id="result">([A-Za-z0-9+/=]+)<\/pre>/u)?.[1];
      assert.ok(token,variant+' browser did not report an attack result: '+stdout.slice(0,1000));
      observations.push(/** @type {{value:number,boundSource:string,sources:string[]}} */(
        JSON.parse(Buffer.from(token,'base64').toString('utf8'))
      ));
    }
    const [directNative,directProtected,wrappedNative,wrappedProtected]=observations;
    assert.equal(directNative.value,directProtected.value,'direct target computation agrees');
    assert.equal(directNative.boundSource,directProtected.boundSource,
      'the direct public bound function reports the same generic source');
    assert.deepEqual(directProtected.sources,directNative.sources,
      'the refused direct target remains source-identical');
    assert.ok(directProtected.sources.some(text=>text.includes('owner.secretField')),
      'bind interception can read the direct target source, which is why its rewrite is refused');

    assert.equal(wrappedNative.value,wrappedProtected.value,'wrapped computation agrees');
    assert.equal(wrappedNative.boundSource,wrappedProtected.boundSource,
      'the wrapped public bound function reports the same generic source');
    assert.ok(wrappedNative.sources.some(text=>text.includes('privateRead(')),
      'the host captures the source-stable wrapper target');
    assert.deepEqual(wrappedProtected.sources,wrappedNative.sources,
      'the intercepted wrapper source remains byte-identical');
    assert.ok(!wrappedProtected.sources.some(text=>/owner\.|_p[0-9a-f]{10}/u.test(text)),
      'the bind hook must not capture the private helper source');
    assert.equal(wrappedProtected.sources.length,1,
      'only the bound wrapper is observed by the pre-import bind hook');

    const result={
      browser:'Chromium',
      directRefusedKeys:direct.files[0].metrics.properties,
      wrappedPrivateKeys:wrapped.files[0].metrics.properties,
      directCapturedFunctions:directProtected.sources.length,
      wrappedCapturedFunctions:wrappedProtected.sources.length
    };
    console.log('BOUND_RUNTIME_BROWSER_INTERCEPTION '+JSON.stringify(result));
    return result;
  }finally{
    await new Promise(resolve=>server.close(resolve));
  }
}
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={main};
