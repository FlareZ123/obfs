'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {spawnSync}=require('node:child_process');
const {obfuscateFiles}=require('../src');
const {atomicWrite}=require('../src/atomic');
const {hasTerminalUrlDotSegment,hasUrlPathnameNormalizationHazard}=require('../src/esm-url-paths');

/**
 * Verify narrowly proven imported identity functions against Node's native ESM linker.
 * @param {string} utility
 * @param {string} main
 * @param {number} renamed
 * @returns {Promise<void>}
 */
async function check(utility,main,renamed) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-identity-import-'));
  /** @type {{path:string,sourceType:'module',code:string}[]} */
  const files=[
    {path:'state.mjs',sourceType:'module',code:'export const state={secretField:17};'},
    {path:'util.mjs',sourceType:'module',code:utility},
    {path:'main.mjs',sourceType:'module',code:main}
  ];
  try {
    /** @param {typeof files|ReturnType<typeof obfuscateFiles>['files']} sources */
    async function execute(sources) {
      for(const file of sources)await atomicWrite(path.join(dir,file.path),file.code);
      const result=spawnSync(process.execPath,[path.join(dir,'main.mjs')],{encoding:'utf8'});
      assert.equal(result.status,0,result.stderr);
      return result.stdout;
    }
    const baseline=await execute(files);
    const output=obfuscateFiles(files,{mode:'coo',seed:'cross-identity',closedWorld:true,strings:false,identifiers:false});
    assert.equal(output.crossFile.properties,renamed);
    assert.equal(await execute(output.files),baseline);
  } finally {await fs.rm(dir,{recursive:true,force:true});}
}

/**
 * Verify a named ESM factory returning a fresh plain object against native ESM.
 * @param {string} factory
 * @param {string} main
 * @param {number} renamed
 * @param {'coo'|'sno'|'sco'} [mode]
 * @param {string} [relay]
 * @param {string} [identityModule]
 * @param {boolean} [closedWorld]
 * @returns {Promise<void>}
 */
async function checkFactory(factory,main,renamed,mode='coo',relay,identityModule,closedWorld=true) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-exported-factory-'));
  const files=/** @type {import('../src/core').SourceFile[]} */ ([
    {path:'state.mjs',sourceType:'module',code:factory},
    ...(relay?[{path:'relay.mjs',sourceType:'module',code:relay}]:[]),
    ...(identityModule?[{path:'identity.mjs',sourceType:'module',code:identityModule}]:[]),
    {path:'main.mjs',sourceType:'module',code:main}
  ]);
  try {
    /** @param {typeof files|ReturnType<typeof obfuscateFiles>['files']} sources */
    async function execute(sources) {
      for(const file of sources)await atomicWrite(path.join(dir,file.path),file.code);
      const result=spawnSync(process.execPath,[path.join(dir,'main.mjs')],{encoding:'utf8'});
      assert.equal(result.status,0,result.stderr);
      return result.stdout;
    }
    const baseline=await execute(files);
    const output=obfuscateFiles(files,{
      mode,seed:'cross-file-exported-factory-return',
      closedWorld,strings:false,identifiers:false
    });
    assert.equal(output.crossFile.properties,renamed);
    if(renamed>0) {
      assert.equal(output.crossFile.objects,1);
      const state=output.files.find(file=>file.path==='state.mjs');
      const entry=output.files.find(file=>file.path==='main.mjs');
      assert.ok(state&&entry);
      assert.doesNotMatch(String(state.code),/secretField|otherField/u);
      assert.doesNotMatch(String(entry.code),/secretField|otherField/u);
    }
    assert.equal(await execute(output.files),baseline);
  } finally {await fs.rm(dir,{recursive:true,force:true});}
}

const identity='export function identity(x){return x;}';

test('cross-module identity-return preserves an object alias and renames own field',async()=>{
  await check(identity,
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";const result=identity(state);console.log(result.secretField);',1);
});

test('imported pure identity function alias can forward into a second local const',async()=>{
  await check(identity,
    'import {state} from "./state.mjs";import {identity as relay} from "./util.mjs";const a=relay(state);const b=a;console.log(b.secretField);',1);
});

test('pure identity call with discarded return does not cause an escape',async()=>{
  await check(identity,
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";identity(state);console.log(state.secretField);',1);
});

test('reflecting utility function cannot be summarized as a pure identity',async()=>{
  await check('export function identity(x){Object.keys(x);return x;}',
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";const v=identity(state);console.log(v.secretField);',0);
});

test('async identity function cannot be treated as a synchronous alias',async()=>{
  await check('export async function identity(x){return x;}',
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";identity(state).then(v=>console.log(v.secretField));',0);
});

test('identity result stored into opaque container still blocks private shape rewrite',async()=>{
  await check(identity,
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";const box={result:identity(state)};console.log(box.result.secretField);',0);
});

test('reassigned exported identity is not a stable cross-module summary',async()=>{
  await check('export function identity(x){return x;} identity=function(x){console.log(Object.keys(x)[0]);return x;};',
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";const v=identity(state);console.log(v.secretField);',0);
});

test('default-parameter wrapper is outside the pure imported identity proof',async()=>{
  await check('export function identity(x=0){return x;}',
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";const v=identity(state);console.log(v.secretField);',0);
});

test('top-level const alias of a proven imported identity supports direct forwarding',async()=>{
  await check(identity,
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";const invoke=identity;const v=invoke(state);console.log(v.secretField);',1);
});

test('imported identity passed through an opaque function holder still refuses rewriting',async()=>{
  await check(identity,
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";'+
    'const invoke=identity;const holder={fn:invoke};'+
    'const v=holder.fn(state);console.log(v.secretField);',0);
});

test('immutable exported arrow identity enables cross-file alias flow',async()=>{
  await check('export const identity=x=>x;',
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";const v=identity(state);console.log(v.secretField);',1);
});

test('async exported arrow is never summarized as a synchronous alias',async()=>{
  await check('export const identity=async x=>x;',
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";identity(state).then(v=>console.log(v.secretField));',0);
});

test('arrow wrapper with a side-effect expression cannot forward ownership',async()=>{
  await check('export const identity=x=>(Object.keys(x),x);',
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";const v=identity(state);console.log(v.secretField);',0);
});

test('immutable exported function expression forwards object alias',async()=>{
  await check('export const identity=function(x){return x;};',
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";const v=identity(state);console.log(v.secretField);',1);
});

test('immutable exported named function expression forwards object alias',async()=>{
  await check('export const identity=function inner(x){return x;};',
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";const v=identity(state);console.log(v.secretField);',1);
});

test('immutable exported block-body arrow identity forwards object alias',async()=>{
  await check('export const identity=x=>{return x;};',
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";const v=identity(state);console.log(v.secretField);',1);
});

test('generator function expression is outside synchronous identity proof',async()=>{
  await check('export const identity=function*(x){return x;};',
    'import {state} from "./state.mjs";import {identity} from "./util.mjs";const v=identity(state).next().value;console.log(v.secretField);',0);
});

test('imported exported factories return fresh objects through cross-file identity calls in all modes',async()=>{
  const main='import {makeState} from "./state.mjs";'+
    'import {identity} from "./identity.mjs";'+
    'const first=makeState();const second=makeState();'+
    'const carried=identity(first);'+
    'console.log(carried.secretField+second.otherField);';
  const identityModule='export function identity(value){return value;}';
  const factories=[
    'export function makeState(){return {secretField:17,otherField:5};}',
    'export const makeState=()=>({secretField:17,otherField:5});',
    'export const makeState=function(){return {secretField:17,otherField:5};};'
  ];
  for(const mode of ['coo','sno','sco']) {
    for(const factory of factories) {
      await checkFactory(factory,main,2,mode,undefined,identityModule);
    }
  }
});


test('imported exported factory proof declines escaping and source-observed callables',async()=>{
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  const cases=[
    ['factory alias',
      'import {makeState} from "./state.mjs";const factory=makeState;'+
      'const first=factory();console.log(first.secretField);'],
    ['function source observation',
      'import {makeState} from "./state.mjs";const first=makeState();'+
      'console.log(makeState.toString().length+first.secretField);'],
    ['escaped result',
      'import {makeState} from "./state.mjs";const first=makeState();'+
      'globalThis.leaked=first;console.log(Object.keys(globalThis.leaked)[0]);'],
    ['namespace import',
      'import * as state from "./state.mjs";const first=state.makeState();'+
      'console.log(first.secretField);'],
    ['optional factory call',
      'import {makeState} from "./state.mjs";const first=makeState?.();'+
      'console.log(first.secretField);'],
    ['factory call with arguments',
      'import {makeState} from "./state.mjs";const first=makeState(1);'+
      'console.log(first.secretField);']
  ];
  for(const [description,main] of cases) {
    await checkFactory(factory,main,0);
  }
});


test('imported factory proof declines namespace reexports of the producer module',async()=>{
  await checkFactory(
    'export function makeState(){return {secretField:17,otherField:5};}',
    'import {state} from "./relay.mjs";const first=state.makeState();'+
      'console.log(first.secretField);',
    0,'coo','export * as state from "./state.mjs";'
  );
});


test('imported factory proof declines implicit-coercion and integer-index keys',async()=>{
  await checkFactory(
    'export function makeState(){return {"0":17,otherField:5};}',
    'import {makeState} from "./state.mjs";const first=makeState();'+
      'console.log(Object.keys(first).join(",")+first.otherField);',
    0
  );
  await checkFactory(
    'export function makeState(){return {toString:17,otherField:5};}',
    'import {makeState} from "./state.mjs";const first=makeState();'+
      'let text;try{text=String(first);}catch(error){text=error.name;}'+
      'console.log(text+first.otherField);',
    0
  );
  await checkFactory(
    'export function makeState(){return {then:17,otherField:5};}',
    'import {makeState} from "./state.mjs";const first=makeState();'+
      'console.log(first.then+first.otherField);',
    0
  );
});


test('factory results retain ownership through multi-slot records and tuples',async()=>{
  const identityModule='export function identity(value){return value;}';
  const recordMain='import {makeState} from "./state.mjs";'+
    'import {identity} from "./identity.mjs";'+
    'const first=makeState();const second=makeState();'+
    'const carrier={left:first,right:first};'+
    'const left=carrier.left;const right=carrier.right;const carried=identity(left);'+
    'console.log(carried.secretField+right.otherField+second.otherField);';
  const tupleMain='import {makeState} from "./state.mjs";'+
    'import {identity} from "./identity.mjs";'+
    'const first=makeState();const second=makeState();'+
    'const carrier=[first,first];'+
    'const slot=carrier[0];const peer=carrier[1];const carried=identity(slot);'+
    'console.log(carried.secretField+peer.otherField+second.otherField);';
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  for(const mode of ['coo','sno','sco']) {
    await checkFactory(factory,recordMain,2,mode,undefined,identityModule);
    await checkFactory(factory,tupleMain,2,mode,undefined,identityModule);
  }
});


test('exported factory results are proven across every direct importer',async()=>{
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  const modules=[
    {path:'left.mjs',code:'import {makeState} from "./state.mjs";'+
      'const value=makeState();console.log(value.secretField);'},
    {path:'right.mjs',code:'import {makeState} from "./state.mjs";'+
      'const value=makeState();console.log(value.otherField);'},
    {path:'main.mjs',code:'import "./left.mjs";import "./right.mjs";'}
  ];
  for(const mode of ['coo','sno','sco']) {
    await checkFactoryGraph(factory,modules,2,mode);
  }
});

test('one escaping factory result cancels every importer property edit',async()=>{
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  const modules=[
    {path:'left.mjs',code:'import {makeState} from "./state.mjs";'+
      'const value=makeState();console.log(value.secretField);'},
    {path:'right.mjs',code:'import {makeState} from "./state.mjs";'+
      'const value=makeState();globalThis.leaked=value;console.log(value.otherField);'},
    {path:'main.mjs',code:'import "./left.mjs";import "./right.mjs";'+
      'console.log(Object.keys(globalThis.leaked).join(","));'}
  ];
  await checkFactoryGraph(factory,modules,0);
});

/**
 * Check a factory's direct calls across several independent ESM importers.
 * @param {string} factory
 * @param {{path:string,code:string}[]} modules
 * @param {number} renamed
 * @param {'coo'|'sno'|'sco'} [mode]
 * @returns {Promise<void>}
 */
async function checkFactoryGraph(factory,modules,renamed,mode='coo') {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-factory-graph-'));
  const files=/** @type {import('../src/core').SourceFile[]} */ ([
    {path:'state.mjs',sourceType:'module',code:factory},
    ...modules.map(file=>({path:file.path,sourceType:'module',code:file.code}))
  ]);
  try {
    /** @param {typeof files|ReturnType<typeof obfuscateFiles>['files']} sources */
    async function execute(sources) {
      for(const file of sources)await atomicWrite(path.join(dir,file.path),file.code);
      const result=spawnSync(process.execPath,[path.join(dir,'main.mjs')],{encoding:'utf8'});
      assert.equal(result.status,0,result.stderr);
      return result.stdout;
    }
    const baseline=await execute(files);
    const output=obfuscateFiles(files,{
      mode,seed:'cross-file-exported-factory-graph',
      closedWorld:true,strings:false,identifiers:false
    });
    assert.equal(output.crossFile.properties,renamed);
    if(renamed>0) {
      const state=output.files.find(file=>file.path==='state.mjs');
      const left=output.files.find(file=>file.path==='left.mjs');
      const right=output.files.find(file=>file.path==='right.mjs');
      assert.ok(state&&left&&right);
      for(const file of [state,left,right]) {
        assert.ok(file);
        assert.doesNotMatch(String(file.code),/secretField|otherField/u);
      }
    }
    assert.equal(await execute(output.files),baseline);
  } finally {await fs.rm(dir,{recursive:true,force:true});}
}


test('distinct factory results retain ownership through multi-slot records and tuples',async()=>{
  const identityModule='export function identity(value){return value;}';
  const recordMain='import {makeState} from "./state.mjs";'+
    'import {identity} from "./identity.mjs";'+
    'const first=makeState();const second=makeState();'+
    'const carrier={left:first,right:second};'+
    'const left=carrier.left;const right=carrier.right;const carried=identity(left);'+
    'console.log(carried.secretField+right.otherField);';
  const tupleMain='import {makeState} from "./state.mjs";'+
    'import {identity} from "./identity.mjs";'+
    'const first=makeState();const second=makeState();'+
    'const carrier=[first,second];'+
    'const left=carrier[0];const right=carrier[1];const carried=identity(left);'+
    'console.log(carried.secretField+right.otherField);';
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  for(const mode of ['coo','sno','sco']) {
    await checkFactory(factory,recordMain,2,mode,undefined,identityModule);
    await checkFactory(factory,tupleMain,2,mode,undefined,identityModule);
  }
});


test('factory importer inventory refuses a WHATWG URL versus POSIX C0 path alias',async()=>{
  const specifier='./a/.\t/../state.mjs';
  const files=/** @type {import('../src/core').SourceFile[]} */ ([
    {path:'state.mjs',sourceType:'module',
      code:'export function makeState(){return {secretField:23,otherField:5};}'},
    {path:'a/state.mjs',sourceType:'module',
      code:'export function makeState(){return {secretField:41,otherField:7};}'},
    {path:'main.mjs',sourceType:'module',code:
      'import {makeState} from '+JSON.stringify(specifier)+';'+
      'const value=makeState();console.log(value.secretField+0);'}
  ]);
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-factory-url-path-'));
  try {
    /** @param {typeof files|ReturnType<typeof obfuscateFiles>['files']} sources */
    async function execute(sources) {
      for(const file of sources)await atomicWrite(path.join(dir,file.path),file.code);
      const result=spawnSync(process.execPath,[path.join(dir,'main.mjs')],{encoding:'utf8'});
      assert.equal(result.status,0,result.stderr);
      return result.stdout;
    }
    const baseline=await execute(files);
    assert.equal(baseline.trim(),'23','Native WHATWG URL resolution must select the root state module');
    for(const mode of ['coo','sno','sco']) {
      const output=obfuscateFiles(files,{
        mode,seed:'agent9-factory-url-path-identity',closedWorld:true,
        strings:false,identifiers:false
      });
      assert.equal(output.crossFile.properties,0,
        mode+' must refuse an incomplete importer inventory rather than rename the POSIX decoy');
      assert.equal(await execute(output.files),baseline,mode+' native/emitted parity');
    }
  } finally {await fs.rm(dir,{recursive:true,force:true});}
});


test('factory proof refuses in-program observation of exported factory source',async()=>{
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  const main='import {makeState} from "./state.mjs";'+
    'const first=makeState();'+
    'console.log(makeState.toString().includes("secretField"),'+
      'Function.prototype.toString.call(makeState).includes("otherField"),'+
      'Reflect.apply(Function.prototype.toString,makeState,[]).includes("secretField"),'+
      'first.secretField);';
  for(const mode of ['coo','sno','sco'])
    await checkFactory(factory,main,0,mode);
});


test('factory proof tracks arithmetic compound writes through distinct record and tuple roots',async()=>{
  const identityModule='export function identity(value){return value;}';
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  const main='import {makeState} from "./state.mjs";'+
    'import {identity} from "./identity.mjs";'+
    'const first=makeState();const second=makeState();'+
    'const record={left:first,right:second};'+
    'const recordLeft=record.left;const recordRight=record.right;'+
    'const tuple=[first,second];'+
    'const tupleLeft=tuple[0];const tupleRight=tuple[1];'+
    'const carried=identity(recordLeft);'+
    'function update(n){first.secretField+=n;second.otherField+=(n^3);'+
      'return (carried.secretField+recordRight.otherField+tupleLeft.otherField+tupleRight.secretField)|0;}'+
    'let total=0;for(let i=0;i<1000;i++)total=(total+update(i|0))|0;console.log(total);';
  for(const mode of ['coo','sno','sco'])
    await checkFactory(factory,main,2,mode,undefined,identityModule);
});


test('factory proof refuses nonliteral simple and logical compound writes',async()=>{
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  const writes=[
    ['simple nonliteral assignment','first.secretField=n;'],
    ['logical and assignment','first.secretField&&=n;'],
    ['logical or assignment','first.secretField||=n;'],
    ['nullish assignment','first.secretField??=n;']
  ];
  for(const [label,write] of writes){
    const main='import {makeState} from "./state.mjs";'+
      'const first=makeState();'+
      'function update(n){'+write+'return first.secretField;}'+
      'console.log('+JSON.stringify(label)+',update(7));';
    for(const mode of ['coo','sno','sco'])
      await checkFactory(factory,main,0,mode);
  }
});


test('factory proof refuses namespace import and factory re-export paths',async()=>{
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  const namespaceMain='import * as state from "./state.mjs";'+
    'const first=state.makeState();console.log(first.secretField);';
  const reexportMain='import {makeState} from "./state.mjs";'+
    'export {makeState};'+
    'const first=makeState();console.log(first.secretField);';
  for(const main of [namespaceMain,reexportMain])
    for(const mode of ['coo','sno','sco'])
      await checkFactory(factory,main,0,mode);
});


test('factory proof handles separate direct roots imported under multiple local aliases',async()=>{
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  const main='import {makeState as makeA,makeState as makeB} from "./state.mjs";'+
    'const first=makeA();const second=makeB();'+
    'console.log(first.secretField+second.otherField);';
  for(const mode of ['coo','sno','sco'])
    await checkFactory(factory,main,2,mode);
});


test('factory proof refuses property enumeration and serialization observers',async()=>{
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  const main='import {makeState} from "./state.mjs";'+
    'const first=makeState();'+
    'const keys=Object.keys(first).sort().join(",");'+
    'const json=JSON.stringify(first);'+
    'let enumerated="";for(const key in first)enumerated+=key+",";'+
    'console.log(keys,json,enumerated);';
  for(const mode of ['coo','sno','sco'])
    await checkFactory(factory,main,0,mode);
});


test('factory proof requires explicit closed-world consumer coverage',async()=>{
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  const main='import {makeState} from "./state.mjs";'+
    'const first=makeState();console.log(first.secretField);';
  for(const mode of ['coo','sno','sco'])
    await checkFactory(factory,main,0,mode,undefined,undefined,false);
});

test('factory proof refuses every dynamic import in the supplied ESM group',async()=>{
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  const main='import {makeState} from "./state.mjs";const value=makeState();'+
    'await import("node:fs");console.log(value.secretField);';
  for(const mode of ['coo','sno','sco'])
    await checkFactory(factory,main,0,mode);
});

test('URL module identity guard rejects terminal dot segments but permits interior normalization',()=>{
  for(const specifier of ['./state.mjs/.','./state.mjs/..',
    './state.mjs/.?v=1','./state.mjs/..#fragment'])
    assert.equal(hasTerminalUrlDotSegment(specifier),true,specifier);
  for(const specifier of ['./state.mjs','./folder/../state.mjs',
    './folder/./state.mjs','./state.mjs/'])
    assert.equal(hasTerminalUrlDotSegment(specifier),false,specifier);
});

test('URL module identity guard rejects pathname controls and trimmed trailing spaces',()=>{
  const controls=Array.from({length:32},(_,i)=>String.fromCharCode(i)).concat(String.fromCharCode(127));
  for(const control of controls){
    assert.equal(hasUrlPathnameNormalizationHazard('./folder/x'+control+'/state.mjs'),true);
    assert.equal(hasUrlPathnameNormalizationHazard('./folder/state.mjs?value='+control),false);
    assert.equal(hasUrlPathnameNormalizationHazard('./folder/state.mjs#fragment'+control),false);
  }
  assert.equal(hasUrlPathnameNormalizationHazard('./folder/state.mjs '),true);
  assert.equal(hasUrlPathnameNormalizationHazard('./folder/state.mjs?query '),false);
  assert.equal(hasUrlPathnameNormalizationHazard('./folder/hello world.mjs'),false);
});

test('factory proof accepts immutable exported arrow and function-expression factories',async()=>{
  const main='import {makeState} from "./state.mjs";const value=makeState();'+
    'console.log(value.secretField);';
  const factories=[
    'export const makeState=()=>({secretField:17});',
    'export const makeState=function createState(){return {secretField:17};};'
  ];
  for(const factory of factories)
    for(const mode of ['coo','sno','sco'])
      await checkFactory(factory,main,1,mode);
});

test('factory proof refuses unsupported declarations and indirect call forms',async()=>{
  const cases=[
    {
      factory:'export const makeState=function makeState(){return {secretField:17};};',
      main:'import {makeState} from "./state.mjs";const value=makeState();console.log(value.secretField);'
    },
    {
      factory:'export async function makeState(){return {secretField:17};}',
      main:'import {makeState} from "./state.mjs";const value=await makeState();console.log(value.secretField);'
    },
    {
      factory:'export function* makeState(){yield {secretField:17};}',
      main:'import {makeState} from "./state.mjs";const value=makeState().next().value;console.log(value.secretField);'
    },
    {
      factory:'export function makeState(arg){return {secretField:17};}',
      main:'import {makeState} from "./state.mjs";const value=makeState(1);console.log(value.secretField);'
    },
    {
      factory:'export default function makeState(){return {secretField:17};}',
      main:'import makeState from "./state.mjs";const value=makeState();console.log(value.secretField);'
    },
    {
      factory:'export function makeState(){return {["secretField"]:17};}',
      main:'import {makeState} from "./state.mjs";const value=makeState();console.log(value.secretField);'
    },
    {
      factory:'export function makeState(){return {get secretField(){return 17;}};}',
      main:'import {makeState} from "./state.mjs";const value=makeState();console.log(value.secretField);'
    },
    {
      factory:'export function makeState(){return {secretField:17};}',
      main:'import {makeState} from "./state.mjs";const alias=makeState;const value=alias();console.log(value.secretField);'
    },
    {
      factory:'export function makeState(){return {secretField:17};}',
      main:'import {makeState} from "./state.mjs";const value=makeState?.();console.log(value.secretField);'
    },
    {
      factory:'export function makeState(){return {secretField:17};}',
      main:'import {makeState} from "./state.mjs";const value=makeState.call(null);console.log(value.secretField);'
    },
    {
      factory:'export function makeState(){return {secretField:17};}',
      main:'import {makeState} from "./state.mjs";const value=Reflect.apply(makeState,null,[]);console.log(value.secretField);'
    }
  ];
  for(const item of cases)
    await checkFactory(item.factory,item.main,0,'coo');
});

test('factory proof refuses result roots from different scopes and mutable bindings',async()=>{
  const factory='export function makeState(){return {secretField:17};}';
  const cases=[
    'import {makeState} from "./state.mjs";function left(){const first=makeState();return first.secretField;}'+
      'function right(){const second=makeState();return second.secretField;}console.log(left()+right());',
    'import {makeState} from "./state.mjs";let value=makeState();console.log(value.secretField);',
    'import {makeState} from "./state.mjs";var value=makeState();console.log(value.secretField);'
  ];
  for(const main of cases)
    await checkFactory(factory,main,0,'coo');
});

test('factory proof refuses an exported factory whose binding can be replaced by direct eval',async()=>{
  const factory='export function makeState(){return {secretField:17,otherField:5};}'+
    'eval("makeState = function(){return {secretField:41,otherField:7};}");';
  const main='import {makeState} from "./state.mjs";'+
    'const value=makeState();console.log(value.secretField+value.otherField);';
  await checkFactory(factory,main,0);
});

test('factory proof refuses a case-folded import alias to an in-group exporter',async()=>{
  const files=/** @type {import('../src/core').SourceFile[]} */([
    {path:'state.mjs',sourceType:'module',
      code:'export function makeState(){return {secretField:17};}'},
    {path:'canonical.mjs',sourceType:'module',
      code:'import {makeState} from "./state.mjs";const value=makeState();console.log(value.secretField);'},
    {path:'case-alias.mjs',sourceType:'module',
      code:'import {makeState} from "./STATE.mjs";const value=makeState();console.log(value.secretField);'},
    {path:'entry.mjs',sourceType:'module',
      code:'import "./canonical.mjs";import "./case-alias.mjs";'}
  ]);
  const output=obfuscateFiles(files,{
    mode:'coo',seed:'factory-case-folded-import-alias',
    closedWorld:true,strings:false,identifiers:false
  });
  if(process.platform==='win32'){
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-case-folded-factory-'));
    try{
      /** @param {typeof files|ReturnType<typeof obfuscateFiles>['files']} sources */
      async function execute(sources){
        for(const file of sources)await atomicWrite(path.join(dir,file.path),file.code);
        const result=spawnSync(process.execPath,[path.join(dir,'entry.mjs')],{encoding:'utf8'});
        assert.equal(result.status,0,result.stderr);
        return result.stdout;
      }
      const baseline=await execute(files);
      assert.equal(await execute(output.files),baseline,
        'A case-folded importer must not retain stale property names');
    }finally{await fs.rm(dir,{recursive:true,force:true});}
  }
  assert.equal(output.crossFile.properties,0,
    'Portable path aliases must not be omitted from the closed-world importer inventory');
});

test('factory importer inventory rejects ambiguous URL and filesystem path aliases even beside a canonical importer',()=>{
  const aliases=[
    './state.mjs?variant=1',
    './state.mjs#variant',
    './%73tate.mjs',
    './%2e%2e/state.mjs',
    './a\\\\..\\\\state.mjs',
    './a/./../state.mjs/.',
    './a//../state.mjs',
    './a/.\\t/../state.mjs',
    './state.mjs.',
    './STATE~1.MJS'
  ];
  for(const specifier of aliases){
    const files=/** @type {import('../src/core').SourceFile[]} */([
      {path:'state.mjs',sourceType:'module',
        code:'export function makeState(){return {secretField:17};}'},
      {path:'canonical.mjs',sourceType:'module',
        code:'import {makeState} from "./state.mjs";const value=makeState();console.log(value.secretField);'},
      {path:'alias.mjs',sourceType:'module',
        code:'import {makeState} from '+JSON.stringify(specifier)+
          ';const value=makeState();console.log(value.secretField);'}
    ]);
    const output=obfuscateFiles(files,{
      mode:'coo',seed:'factory-ambiguous-path-'+specifier,
      closedWorld:true,strings:false,identifiers:false
    });
    assert.equal(output.crossFile.properties,0,
      'Ambiguous path alias must cancel the complete cross-file proof: '+JSON.stringify(specifier));
  }
});


test('an untracked importer can observe internal factory source outside the closed-world contract',async()=>{
  // The harness deliberately imports state.mjs directly below. That adds an
  // untracked consumer; this is expected to invalidate the closed-world proof.
  const factory='export function makeState(){return {secretField:17,otherField:5};}';
  const main='import {makeState} from "./state.mjs";'+
    'const value=makeState();console.log(value.secretField+value.otherField);';
  const files=/** @type {import('../src/core').SourceFile[]} */ ([
    {path:'state.mjs',sourceType:'module',code:factory},
    {path:'main.mjs',sourceType:'module',code:main}
  ]);
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-exported-factory-source-'));
  try {
    /** @param {string} root @param {typeof files|ReturnType<typeof obfuscateFiles>['files']} sources */
    async function write(root,sources) {
      await fs.mkdir(root,{recursive:true});
      for(const file of sources)await atomicWrite(path.join(root,file.path),file.code);
    }
    /** @param {string} root @returns {Promise<string>} */
    async function execute(root) {
      const result=spawnSync(process.execPath,[path.join(root,'main.mjs')],{
        encoding:'utf8',timeout:7000
      });
      assert.equal(result.status,0,result.stderr);
      return result.stdout;
    }
    const nativeRoot=path.join(directory,'native');
    await write(nativeRoot,files);
    const nativeNamespace=await import(pathToFileURL(path.join(nativeRoot,'state.mjs')).href);
    const nativeSource=Function.prototype.toString.call(nativeNamespace.makeState);
    assert.match(nativeSource,/secretField/u);
    assert.match(nativeSource,/otherField/u);
    const nativeOutput=await execute(nativeRoot);
    for(const mode of ['coo','sno','sco']) {
      const output=obfuscateFiles(files,{
        mode,seed:'external-exported-factory-source-'+mode,
        closedWorld:true,strings:false,identifiers:false
      });
      assert.equal(output.crossFile.properties,2,mode);
      const emittedRoot=path.join(directory,mode);
      await write(emittedRoot,output.files);
      const emittedNamespace=await import(pathToFileURL(path.join(emittedRoot,'state.mjs')).href);
      const emittedSource=Function.prototype.toString.call(emittedNamespace.makeState);
      assert.notEqual(emittedSource,nativeSource,
        mode+': an external importer can observe the rewritten exported factory body');
      assert.doesNotMatch(emittedSource,/secretField|otherField/u,mode);
      assert.equal(await execute(emittedRoot),nativeOutput,mode);
    }
  } finally {
    await fs.rm(directory,{recursive:true,force:true});
  }
});


test('external source observation permits a source-stable exported wrapper around a private factory reader',async()=>{
  const state='function make(){return {secretField:17,otherField:5};}'+
    'const owner=make();'+
    'function privateRead(){return owner.secretField+owner.otherField;}'+
    'export function read(){return privateRead();}';
  const entry='import {read} from "./state.mjs";export {read};console.log(read());';
  const files=/** @type {import('../src/core').SourceFile[]} */ ([
    {path:'state.mjs',sourceType:'module',code:state},
    {path:'main.mjs',sourceType:'module',code:entry}
  ]);
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-source-stable-wrapper-'));
  try {
    /** @param {string} root @param {typeof files|ReturnType<typeof obfuscateFiles>['files']} sources */
    async function write(root,sources) {
      await fs.mkdir(root,{recursive:true});
      for(const file of sources)await atomicWrite(path.join(root,file.path),file.code);
    }
    /** @param {string} root @returns {Promise<string>} */
    async function execute(root) {
      const result=spawnSync(process.execPath,[path.join(root,'main.mjs')],{
        encoding:'utf8',timeout:7000
      });
      assert.equal(result.status,0,result.stderr);
      return result.stdout;
    }
    const nativeRoot=path.join(directory,'native');
    await write(nativeRoot,files);
    const nativeNamespace=await import(pathToFileURL(path.join(nativeRoot,'main.mjs')).href);
    const nativeSource=Function.prototype.toString.call(nativeNamespace.read);
    assert.equal(await execute(nativeRoot),'22\n');
    for(const mode of ['coo','sno','sco']) {
      const output=obfuscateFiles(files,{
        mode,seed:'source-stable-private-reader-'+mode,
        closedWorld:true,strings:false,identifiers:false
      });
      const stateFile=output.files.find(file=>file.path==='state.mjs');
      assert.equal(stateFile?.metrics.properties,2,mode);
      assert.equal(output.files.find(file=>file.path==='main.mjs')?.code,entry,mode);
      assert.ok(stateFile,mode);
      assert.doesNotMatch(String(stateFile.code),/secretField|otherField/u,mode);
      const emittedRoot=path.join(directory,mode);
      await write(emittedRoot,output.files);
      const emittedNamespace=await import(pathToFileURL(path.join(emittedRoot,'main.mjs')).href);
      assert.equal(Function.prototype.toString.call(emittedNamespace.read),nativeSource,
        mode+': exported wrapper source is unchanged');
      assert.equal(await execute(emittedRoot),'22\n',mode);
    }
  } finally {
    await fs.rm(directory,{recursive:true,force:true});
  }
});


test('source-stable public wrapper retains private same-module object-reader yield',async()=>{
  const state='const owner={secretField:17,otherField:5};'+
    'function privateRead(){return owner.secretField+owner.otherField;}'+
    'export function read(){return privateRead();}';
  const entry='import {read} from "./state.mjs";export {read};console.log(read());';
  const files=/** @type {import('../src/core').SourceFile[]} */ ([
    {path:'state.mjs',sourceType:'module',code:state},
    {path:'main.mjs',sourceType:'module',code:entry}
  ]);
  const output=obfuscateFiles(files,{
    mode:'coo',seed:'source-stable-private-object-reader',
    closedWorld:true,strings:false,identifiers:false
  });
  const stateFile=output.files.find(file=>file.path==='state.mjs');
  assert.equal(stateFile?.metrics.properties,2);
  assert.doesNotMatch(String(stateFile?.code),/secretField|otherField/u);
  assert.equal(output.files.find(file=>file.path==='main.mjs')?.code,entry);
});


test('closed-world internal exported reader can rename its private factory owner',async()=>{
  const state='function make(){return {secretField:17,otherField:5};}'+
    'const owner=make();'+
    'export function read(){return owner.secretField+owner.otherField;}';
  const entry='import {read} from "./state.mjs";console.log(read());';
  const files=/** @type {import('../src/core').SourceFile[]} */ ([
    {path:'state.mjs',sourceType:'module',code:state},
    {path:'entry.mjs',sourceType:'module',code:entry}
  ]);
  const output=obfuscateFiles(files,{
    mode:'coo',seed:'closed-world-internal-exported-reader',
    closedWorld:true,strings:false,identifiers:false
  });
  const stateFile=output.files.find(file=>file.path==='state.mjs');
  assert.equal(stateFile?.metrics.objects,1);
  assert.equal(stateFile?.metrics.properties,2);
  assert.doesNotMatch(String(stateFile?.code),/secretField|otherField/u);
  assert.equal(output.files.find(file=>file.path==='entry.mjs')?.code,entry);
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-internal-exported-reader-'));
  try {
    /** @param {typeof files|ReturnType<typeof obfuscateFiles>['files']} sources */
    async function execute(root,sources) {
      await fs.mkdir(root,{recursive:true});
      for(const file of sources)await atomicWrite(path.join(root,file.path),file.code);
      const result=spawnSync(process.execPath,[path.join(root,'entry.mjs')],{
        encoding:'utf8',timeout:7000
      });
      assert.equal(result.status,0,result.stderr);
      return result.stdout;
    }
    assert.equal(await execute(path.join(directory,'native'),files),'22\n');
    assert.equal(await execute(path.join(directory,'emitted'),output.files),'22\n');
  } finally {
    await fs.rm(directory,{recursive:true,force:true});
  }
});


test('closed-world internal reader remains source-sensitive when the entry observes its source',()=>{
  const state='function make(){return {secretField:17,otherField:5};}'+
    'const owner=make();'+
    'export function read(){return owner.secretField+owner.otherField;}';
  const entry='import {read} from "./state.mjs";console.log(read.toString());';
  const output=obfuscateFiles([
    {path:'state.mjs',sourceType:'module',code:state},
    {path:'entry.mjs',sourceType:'module',code:entry}
  ],{
    mode:'coo',seed:'closed-world-internal-reader-source-observer',
    closedWorld:true,strings:false,identifiers:false
  });
  const stateFile=output.files.find(file=>file.path==='state.mjs');
  assert.equal(stateFile?.metrics.objects,0);
  assert.equal(stateFile?.metrics.properties,0);
  assert.equal(stateFile?.code,state);
});

test('closed-world internal reader is not private when the entry re-exports it',()=>{
  const state='function make(){return {secretField:17,otherField:5};}'+
    'const owner=make();'+
    'export function read(){return owner.secretField+owner.otherField;}';
  const entry='export {read} from "./state.mjs";';
  const output=obfuscateFiles([
    {path:'state.mjs',sourceType:'module',code:state},
    {path:'entry.mjs',sourceType:'module',code:entry}
  ],{
    mode:'coo',seed:'closed-world-internal-reader-reexport',
    closedWorld:true,strings:false,identifiers:false
  });
  const stateFile=output.files.find(file=>file.path==='state.mjs');
  assert.equal(stateFile?.metrics.objects,0);
  assert.equal(stateFile?.metrics.properties,0);
  assert.equal(stateFile?.code,state);
});
