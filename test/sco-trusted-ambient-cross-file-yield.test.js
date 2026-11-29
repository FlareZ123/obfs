'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const http=require('node:http');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {createScoHandler}=require('../src');
const {atomicWrite}=require('../src/atomic');

/** @typedef {{path:string,sourceType:'module',code:string}} ModuleFile */

/**
 * Ask one real SCO handler for each member of a closed ESM publication.
 * @param {ModuleFile[]} files
 * @param {{closedWorld:true,trustedAmbientGlobals?:string[]}} options
 * @returns {Promise<ModuleFile[]>}
 */
async function receive(files,options) {
  const server=http.createServer(createScoHandler(files,options));
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  try {
    const address=server.address();
    assert.ok(address&&typeof address==='object');
    /** @type {ModuleFile[]} */
    const output=[];
    for(const file of files) {
      const response=await fetch('http://127.0.0.1:'+address.port+'/obfs/'+file.path);
      assert.equal(response.status,200,file.path);
      output.push({...file,code:await response.text()});
    }
    return output;
  } finally {
    await new Promise((resolve,reject)=>server.close(error=>
      error?reject(error):resolve()));
  }
}

/**
 * Execute native or actually served modules with the same host-owned globals.
 * @param {ModuleFile[]} files
 * @param {string} [hostSource]
 * @returns {Promise<string>}
 */
async function execute(files,hostSource='globalThis.appTag=5;') {
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-sco-ambient-yield-'));
  try {
    for(const file of files) {
      await atomicWrite(path.join(directory,file.path),file.code);
    }
    await atomicWrite(path.join(directory,'host.mjs'),hostSource);
    const child=spawnSync(process.execPath,[
      '--import',path.join(directory,'host.mjs'),
      path.join(directory,'entry.mjs')
    ],{encoding:'utf8',timeout:10000,maxBuffer:1024*1024});
    if(child.error)throw child.error;
    assert.equal(child.status,0,child.stderr);
    return child.stdout.trim();
  } finally {
    await fs.rm(directory,{recursive:true,force:true});
  }
}

/** @param {string} [entryTail] @returns {ModuleFile[]} */
function graph(entryTail='') {
  return [
    {path:'state.mjs',sourceType:'module',code:
      'export const state={secretField:17};'},
    {path:'entry.mjs',sourceType:'module',code:[
      'import {state} from "./state.mjs";',
      entryTail,
      'console.log(JSON.stringify({value:state.secretField+globalThis.appTag}));'
    ].filter(Boolean).join('\n')}
  ];
}

test('SCO threads an exact trusted ambient name into closed-world cross-file proof',async()=>{
  const original=graph();
  const expected=await execute(original);
  assert.equal(expected,'{"value":22}');

  const emitted=await receive(original,{
    closedWorld:true,
    trustedAmbientGlobals:['appTag']
  });
  assert.doesNotMatch(emitted[0].code,/secretField/u,
    'the exported owner field must be renamed');
  assert.doesNotMatch(emitted[1].code,/secretField/u,
    'the imported consumer must use the same renamed field');
  assert.equal(await execute(emitted),expected,
    'the actually served ESM graph must preserve native behavior');
});

test('a different trusted ambient name does not admit the appTag host property',async()=>{
  const original=graph();
  const emitted=await receive(original,{
    closedWorld:true,
    trustedAmbientGlobals:['anotherReviewedName']
  });
  assert.match(emitted[0].code,/secretField/u);
  assert.match(emitted[1].code,/secretField/u);
  assert.equal(await execute(emitted),await execute(original));
});

test('trusting appTag does not trust a separate unreviewed ambient source capability',async()=>{
  const original=graph('const observed=globalThis.ambientFilesystem.source;');
  const emitted=await receive(original,{
    closedWorld:true,
    trustedAmbientGlobals:['appTag']
  });
  assert.match(emitted[0].code,/secretField/u);
  assert.match(emitted[1].code,/secretField/u);
  const host='globalThis.appTag=5;globalThis.ambientFilesystem={source:"source-marker"};';
  assert.equal(await execute(emitted,host),await execute(original,host));
});
