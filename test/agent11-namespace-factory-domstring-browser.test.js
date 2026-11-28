'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const {once}=require('node:events');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const {test}=require('node:test');
const puppeteer=require('puppeteer-core');
const {obfuscateFiles,hasImportedDomStringSourceSink}=require('../src/core');

const BASE_SOURCE_SHA='8d0938eeeaf90ed8c05b0842270ac474f9fcd2f4';
const MODES=/** @type {const} */(['coo','sco','sno']);

/** @typedef {import('../src/core').SourceFile} SourceFile */

/** @returns {SourceFile[]} */
function graph(){
  return [
    {
      path:'target.mjs',sourceType:'module',
      code:[
        'const target=document.createElement("div");',
        'export function makeTarget(){return target;}'
      ].join('\n')
    },
    {
      path:'entry.mjs',sourceType:'module',
      code:[
        'import * as dom from "./target.mjs";',
        'const owner={privateField:71};',
        'const inspect=function privateBinding(){return owner.privateField;};',
        'dom.makeTarget().setAttribute("data-source",inspect);',
        'globalThis.__result={',
        'observed:dom.makeTarget().getAttribute("data-source"),',
        'direct:Function.prototype.toString.call(inspect),',
        'value:inspect()',
        '};'
      ].join('\n')
    }
  ];
}

/**
 * @param {SourceFile[]} files
 * @returns {Map<string,{type:string,body:string}>}
 */
function routeTable(files){
  /** @type {Map<string,{type:string,body:string}>} */
  const routes=new Map();
  for(const file of files){
    routes.set('/'+file.path,{
      type:'text/javascript; charset=utf-8',
      body:String(file.code)
    });
  }
  routes.set('/index.html',{
    type:'text/html; charset=utf-8',
    body:'<!doctype html><html><head><meta charset="utf-8"></head><body>'+
      '<script type="module" src="./entry.mjs"></script></body></html>'
  });
  return routes;
}

/**
 * @param {http.Server} server
 * @returns {Promise<number>}
 */
async function listen(server){
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const address=server.address();
  assert.ok(address&&typeof address!=='string');
  return address.port;
}

/** @param {http.Server} server @returns {Promise<void>} */
async function close(server){
  if(!server.listening)return;
  server.close();
  await once(server,'close');
}

/**
 * @param {string} origin
 * @param {string} variant
 * @param {import('puppeteer-core').Browser} browser
 * @returns {Promise<{observed?:string,direct?:string,value?:number,
 *   errors:string[],loadError:string|null}>}
 */
async function readInChromium(origin,variant,browser){
  const page=await browser.newPage();
  /** @type {string[]} */
  const errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  let result=null;
  let loadError=null;
  try{
    await page.goto(origin+'/'+variant+'/index.html',{waitUntil:'load'});
    await page.waitForFunction('globalThis.__result !== undefined',{timeout:10000});
    result=await page.evaluate(()=>globalThis.__result);
  }catch(error){
    loadError=String(error?.message||error);
  }finally{
    await page.close();
  }
  return {...(result||{}),errors,loadError};
}

test('consumer-side namespace import factory and local factory alias are classified as DOMString source sinks',()=>{
  const files=graph();
  const detected=hasImportedDomStringSourceSink(files);
  const aliasFiles=graph();
  const aliasEntry=aliasFiles.find(file=>file.path==='entry.mjs');
  assert.ok(aliasEntry);
  aliasEntry.code=String(aliasEntry.code).replace(
    'dom.makeTarget().setAttribute("data-source",inspect);',
    'const makeTarget=dom.makeTarget;makeTarget().setAttribute("data-source",inspect);'
  );
  const aliasDetected=hasImportedDomStringSourceSink(aliasFiles);
  process.stdout.write('NAMESPACE_FACTORY_CLASSIFIER '+String(detected)+'\\n');
  process.stdout.write('NAMESPACE_FACTORY_ALIAS_CLASSIFIER '+String(aliasDetected)+'\\n');
  assert.equal(detected,true,
    'import * as dom; dom.makeTarget().setAttribute(..., function) must reach the native DOMString proof');
  assert.equal(aliasDetected,true,
    'const makeTarget=dom.makeTarget; makeTarget().setAttribute(..., function) must reach the native DOMString proof');
});

test('real Chromium preserves exact Function#toString across a namespace-imported DOM factory', {
  skip:process.platform!=='linux'||process.env.RUN_NAMESPACE_FACTORY_BROWSER!=='1',
  timeout:120000
},async()=>{
  const chromium=process.env.CHROMIUM_BIN||'/usr/bin/google-chrome';
  const resolved=spawnSync('which',[chromium],{encoding:'utf8'});
  assert.equal(resolved.status,0,resolved.stderr||resolved.error?.message);
  const executablePath=resolved.stdout.trim();
  assert.ok(executablePath.startsWith('/'));
  const version=spawnSync(executablePath,['--version'],{encoding:'utf8'});
  assert.equal(version.status,0,version.stderr||version.error?.message);
  const original=graph();
  const nativeRoutes=routeTable(original);
  const classifierDetected=hasImportedDomStringSourceSink(original);
  const aliasGraph=graph();
  const aliasEntry=aliasGraph.find(file=>file.path==='entry.mjs');
  assert.ok(aliasEntry);
  aliasEntry.code=String(aliasEntry.code).replace(
    'dom.makeTarget().setAttribute("data-source",inspect);',
    'const makeTarget=dom.makeTarget;makeTarget().setAttribute("data-source",inspect);'
  );
  const aliasClassifierDetected=hasImportedDomStringSourceSink(aliasGraph);
  /** @type {Record<string,unknown>[]} */
  const receipts=[];
  const artifactDir=path.join(process.cwd(),'artifacts');
  const artifactPath=path.join(artifactDir,'agent11-namespace-factory-domstring-browser.json');
  await fs.mkdir(artifactDir,{recursive:true});
  const report={
    baseSourceSha:BASE_SOURCE_SHA,
    testCommit:process.env.GITHUB_SHA||null,
    nodeVersion:process.version,
    chromiumVersion:version.stdout.trim(),
    classifierDetected,aliasClassifierDetected,
    cases:receipts
  };
  const writeReport=async()=>fs.writeFile(artifactPath,JSON.stringify(report,null,2));
  await writeReport();
  process.stdout.write('NAMESPACE_FACTORY_START '+JSON.stringify({
    baseSourceSha:BASE_SOURCE_SHA,chromiumVersion:report.chromiumVersion,
    classifierDetected
  })+'\n');
  /** @type {Map<string,Map<string,{type:string,body:string}>>} */
  const variants=new Map();
  for(const mode of MODES){
    process.stdout.write('NAMESPACE_FACTORY_COMPILE '+mode+'\n');
    let transformed;
    try{
      transformed=obfuscateFiles(original,{
        mode,closedWorld:true,seed:'agent11-namespace-factory-'+mode,
        properties:true,identifiers:true,strings:false
      });
    }catch(error){
      receipts.push({mode,compileError:String(error?.stack||error)});
      await writeReport();
      throw error;
    }
    const outputFiles=Array.isArray(transformed?.files)?transformed.files:[];
    const entry=outputFiles.find(file=>file.path==='entry.mjs');
    if(!entry){
      receipts.push({
        mode,outputPaths:outputFiles.map(file=>file.path),
        entryFound:false
      });
      await writeReport();
      throw new Error(mode+' output graph missing entry.mjs');
    }
    const entryContainsPrivateField=String(entry.code).includes('privateField');
    const routes=new Map();
    for(const file of transformed.files){
      routes.set('/'+file.path,{
        type:'text/javascript; charset=utf-8',body:String(file.code)
      });
    }
    routes.set('/index.html',nativeRoutes.get('/index.html'));
    variants.set(mode,routes);
    receipts.push({
      mode,
      entryProperties:entry.metrics.properties,
      entryBindings:entry.metrics.bindings,
      entryContainsPrivateField,
      emittedEntrySha256:require('node:crypto').createHash('sha256').
        update(String(entry.code)).digest('hex')
    });
    await writeReport();
  }

  /** @type {Map<string,{type:string,body:string}>} */
  const allRoutes=new Map();
  for(const mode of MODES){
    const native=routeTable(original);
    for(const [route,item] of native)allRoutes.set('/'+mode+'/native'+route,item);
    for(const [route,item] of variants.get(mode))allRoutes.set('/'+mode+'/emitted'+route,item);
  }
  const server=http.createServer((request,response)=>{
    const item=allRoutes.get(request.url||'');
    if(!item){response.writeHead(404);response.end('not found');return;}
    response.writeHead(200,{
      'content-type':item.type,
      'cache-control':'no-store',
      'x-content-type-options':'nosniff'
    });
    response.end(item.body);
  });
  const port=await listen(server);
  /** @type {import('puppeteer-core').Browser|null} */
  let browser=null;
  try{
    browser=await puppeteer.launch({
      executablePath,
      headless:true,
      args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']
    });
    for(const mode of MODES){
      process.stdout.write('NAMESPACE_FACTORY_BROWSER '+mode+'\n');
      const origin='http://127.0.0.1:'+port+'/'+mode;
      const native=await readInChromium(origin,'native',browser);
      const emitted=await readInChromium(origin,'emitted',browser);
      const receipt=receipts.find(item=>item.mode===mode);
      assert.ok(receipt);
      receipts[receipts.indexOf(receipt)]={
        ...receipt,
        nativeSource:native.observed,
        emittedSource:emitted.observed,
        nativeDirectSource:native.direct,
        emittedDirectSource:emitted.direct,
        nativeSourceValid:typeof native.observed==='string'&&native.observed===native.direct,
        emittedSourceValid:typeof emitted.observed==='string'&&emitted.observed===emitted.direct,
        nativeErrors:native.errors,emittedErrors:emitted.errors,
        nativeLoadError:native.loadError,emittedLoadError:emitted.loadError,
        sourceParity:native.observed===emitted.observed&&native.direct===emitted.direct&&
          native.value===emitted.value,
        nativeValue:native.value,emittedValue:emitted.value
      };
      await writeReport();
    }
    await writeReport();
    process.stdout.write('NAMESPACE_FACTORY_DOMSTRING_CHROMIUM '+JSON.stringify({
      baseSourceSha:BASE_SOURCE_SHA,chromiumVersion:report.chromiumVersion,
      cases:receipts.map(item=>({
        mode:item.mode,entryProperties:item.entryProperties,
        entryContainsPrivateField:item.entryContainsPrivateField,
        sourceParity:item.sourceParity
      }))
    })+'\n');
    for(const receipt of receipts){
      assert.equal(receipt.nativeLoadError,null,String(receipt.mode)+' native page load');
      assert.equal(receipt.emittedLoadError,null,String(receipt.mode)+' emitted page load');
      assert.deepEqual(receipt.nativeErrors,[],String(receipt.mode)+' native browser errors');
      assert.deepEqual(receipt.emittedErrors,[],String(receipt.mode)+' emitted browser errors');
      assert.equal(receipt.nativeValue,71,String(receipt.mode)+' native computation');
      assert.equal(receipt.emittedValue,71,String(receipt.mode)+' emitted computation');
      assert.equal(receipt.nativeSourceValid,true,String(receipt.mode)+' native DOMString conversion');
      assert.equal(receipt.emittedSourceValid,true,String(receipt.mode)+' emitted DOMString conversion');
      assert.equal(receipt.sourceParity,true,String(receipt.mode)+' exact native/emitted Function#toString parity');
      assert.equal(receipt.entryContainsPrivateField,true,String(receipt.mode)+' source-observed property must remain unchanged');
    }
  }finally{
    if(browser)await browser.close();
    await close(server);
  }
});

test('separate safe own-property graph retains positive rewrite yield in every mode',()=>{
  const files=[
    {path:'safe.mjs',sourceType:'module',
      code:'const owner={safePrivate:23};export const safeValue=owner.safePrivate;'},
    {path:'entry.mjs',sourceType:'module',
      code:'import {safeValue} from "./safe.mjs";export const result=safeValue;'}
  ];
  assert.equal(hasImportedDomStringSourceSink(files),false);
  for(const mode of MODES){
    const output=obfuscateFiles(files,{
      mode,closedWorld:true,seed:'agent11-safe-own-property-'+mode,
      properties:true,identifiers:true,strings:false
    });
    const safe=output.files.find(file=>file.path==='safe.mjs');
    assert.ok(safe);
    assert.ok(safe.metrics.properties>=1,
      mode+': independent safe own property must be genuinely rewritten');
    assert.doesNotMatch(String(safe.code),/safePrivate/u);
  }
});
