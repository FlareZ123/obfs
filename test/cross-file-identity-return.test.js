'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {obfuscateFiles}=require('../src');
const {atomicWrite}=require('../src/atomic');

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


test('direct exported-object proof refuses an unlisted ambient source getter',async()=>{
  const state='export const state={secretField:23};';
  const main='import {state} from "./state.mjs";'+
    'const source=ambientFilesystem.source;'+
    'console.log(JSON.stringify([source.includes("secretField"),state.secretField]));';
  const files=/** @type {import('../src/core').SourceFile[]} */([
    {path:'state.mjs',sourceType:'module',code:state},
    {path:'main.mjs',sourceType:'module',code:main}
  ]);
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-direct-object-ambient-getter-'));
  try {
    await atomicWrite(path.join(dir,'host.mjs'),
      'import fs from "node:fs";'+
      'Object.defineProperty(globalThis,"ambientFilesystem",{value:{'+
      'get source(){return fs.readFileSync(new URL("./state.mjs",import.meta.url),"utf8");}'+
      '}});');
    /** @param {typeof files|ReturnType<typeof obfuscateFiles>['files']} sources */
    async function execute(sources){
      for(const file of sources)await atomicWrite(path.join(dir,file.path),file.code);
      const result=spawnSync(process.execPath,['--import','./host.mjs','./main.mjs'],{
        cwd:dir,encoding:'utf8'
      });
      assert.equal(result.status,0,result.stderr);
      return result.stdout;
    }
    const baseline=await execute(files);
    const output=obfuscateFiles(files,{
      mode:'coo',seed:'agent1-direct-object-ambient-getter',
      closedWorld:true,strings:false,identifiers:false
    });
    const emitted=await execute(output.files);
    assert.equal(emitted,baseline,
      'Direct-object property proof must preserve host getter source observations; '+
      'crossFile.properties='+output.crossFile.properties);
    assert.equal(output.crossFile.properties,0,
      'An unproved ambient source getter must cancel the direct-object rename');
  } finally {
    await fs.rm(dir,{recursive:true,force:true});
  }
});


test('global-object and alias access to an ambient source getter veto property rewriting',async()=>{
  const state='export const state={secretField:23};';
  const variants=[
    ['globalThis property','const source=globalThis.ambientFilesystem.source;'],
    ['function formal','function read(root){return root.ambientFilesystem.source;}const source=read(globalThis);'],
    ['constructor formal','function Reader(root){return root.ambientFilesystem.source;}const source=Reader(globalThis);'],
    ['default formal','function read(root=globalThis){return root.ambientFilesystem.source;}const source=read();'],
    ['rest formal second argument','function read(...roots){return roots[1].ambientFilesystem.source;}const source=read(7,globalThis);'],
    ['apply formal with argument hole','function read(first,root){return root.ambientFilesystem.source;}const source=read.apply(null,[,globalThis]);'],
    ['function formal destructuring','function read(root){const {ambientFilesystem}=root;return ambientFilesystem.source;}const source=read(globalThis);'],
    ['function formal assignment destructuring','function read(root){let reader;({ambientFilesystem:reader}=root);return reader.source;}const source=read(globalThis);'],
    ['destructured function formal','function read({ambientFilesystem}){return ambientFilesystem.source;}const source=read(globalThis);'],
    ['aliased function formal','const read=root=>root.ambientFilesystem.source;const alias=read;const source=alias(globalThis);'],
    ['two-function formal relay','function read(root){return root.ambientFilesystem.source;}function relay(value){return read(value);}const source=relay(globalThis);'],
    ['Function.call formal','function read(root){return root.ambientFilesystem.source;}const source=read.call(null,globalThis);'],
    ['Function.apply formal','function read(root){return root.ambientFilesystem.source;}const source=read.apply(null,[globalThis]);'],
    ['Reflect.apply formal','function read(root){return root.ambientFilesystem.source;}const source=Reflect.apply(read,null,[globalThis]);'],
    ['globalThis destructuring','const {ambientFilesystem}=globalThis;const source=ambientFilesystem.source;'],
    ['globalThis destructuring alias','const {ambientFilesystem:reader}=globalThis;const source=reader.source;'],
    ['globalThis rest destructuring','const {...copy}=globalThis;const source=copy.ambientFilesystem.source;'],
    ['globalThis self alias','const source=globalThis.globalThis.ambientFilesystem.source;'],
    ['root alias','const root=globalThis;const source=root.ambientFilesystem.source;'],
    ['Reflect.get','const source=Reflect.get(globalThis,"ambientFilesystem").source;'],
    ['descriptor getter','const descriptor=Object.getOwnPropertyDescriptor(globalThis,"ambientFilesystem");'+
      'const source=descriptor.get.call(globalThis).source;'],
    ['Proxy root','const root=new Proxy(globalThis,{});const source=root.ambientFilesystem.source;'],
    ['revocable Proxy root','const root=Proxy.revocable(globalThis,{}).proxy;const source=root.ambientFilesystem.source;'],
    ['Object.create root','const root=Object.create(globalThis);const source=root.ambientFilesystem.source;'],
    ['Object.setPrototypeOf root','const root={};Object.setPrototypeOf(root,globalThis);const source=root.ambientFilesystem.source;'],
    ['Reflect.setPrototypeOf root','const root={};Reflect.setPrototypeOf(root,globalThis);const source=root.ambientFilesystem.source;'],
    ['object spread','const copy={...globalThis};const source=copy.ambientFilesystem.source;'],
    ['Object.assign','const copy=Object.assign({},globalThis);const source=copy.ambientFilesystem.source;'],
    ['aliased Object.assign','const assign=Object.assign;const copy=assign({},globalThis);const source=copy.ambientFilesystem.source;'],
    ['caller-controlled this receiver','function read(){return this.ambientFilesystem.source;}'+
      'const source=read.call(globalThis);'],
    ['document host-object getter','const source=document.ambientFilesystem.source;'],
    ['same-origin window.open','const source=window.open("./state.mjs").document.body.textContent;'],
    ['MessageEvent source window','const source=event.source.document.body.textContent;'],
    ['string timer source fetch','setTimeout("globalThis.capturedSource=fetch(\'./state.mjs\').then(response=>response.text())",0);const source=await globalThis.capturedSource;']
  ];
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-global-object-ambient-getter-'));
  try {
    await atomicWrite(path.join(dir,'host.mjs'),
      'import fs from "node:fs";'+
      'Object.defineProperty(globalThis,"ambientFilesystem",{configurable:true,enumerable:true,get(){return {'+
      'get source(){return fs.readFileSync(new URL("./state.mjs",import.meta.url),"utf8");}'+
      '};}});'+
      'Object.defineProperty(globalThis,"document",{configurable:true,value:{get ambientFilesystem(){return globalThis.ambientFilesystem;}}});'+
      'globalThis.window={open(url){return {document:{body:{textContent:fs.readFileSync(new URL(url,import.meta.url),"utf8")}}}}};'+
      'globalThis.event={source:{document:{body:{textContent:fs.readFileSync(new URL("./state.mjs",import.meta.url),"utf8")}}}};'+
      'globalThis.fetch=async url=>({text:async()=>fs.readFileSync(new URL(url,import.meta.url),"utf8")});'+
      'globalThis.setTimeout=callback=>typeof callback==="string"?Function(callback)():callback();');
    /** @param {import('../src/core').SourceFile[]} sources */
    async function execute(sources) {
      for(const file of sources)await atomicWrite(path.join(dir,file.path),file.code);
      const result=spawnSync(process.execPath,['--import','./host.mjs','./main.mjs'],{
        cwd:dir,encoding:'utf8'
      });
      assert.equal(result.status,0,result.stderr);
      return result.stdout;
    }
    for(const [label,body] of variants) {
      const main='import {state} from "./state.mjs";'+body+
        'console.log(JSON.stringify([source.includes("secretField"),state.secretField]));';
      const files=/** @type {import('../src/core').SourceFile[]} */([
        {path:'state.mjs',sourceType:'module',code:state},
        {path:'main.mjs',sourceType:'module',code:main}
      ]);
      const baseline=await execute(files);
      const output=obfuscateFiles(files,{
        mode:'coo',seed:'agent1-global-object-ambient-getter-'+label,
        closedWorld:true,strings:false,identifiers:false
      });
      const emitted=await execute(output.files);
      assert.equal(emitted,baseline,label+' changed host-visible getter behavior');
      assert.equal(output.crossFile.properties,0,label+' must veto the direct-object rename');
    }
  } finally {
    await fs.rm(dir,{recursive:true,force:true});
  }
});


test('ambient source capability escapes through exported parameters and aliased root wrappers',async()=>{
  const state='export const state={secretField:23};';
  /** @type {{label:string,utility:string,body:string}[]} */
  const variants=[
    {label:'exported function parameter',utility:'export function read(root){return root.ambientFilesystem.source;}',body:'import {read} from "./reader.mjs";const source=read(globalThis);'},
    {label:'imported callable alias and root alias',utility:'export function read(root){return root.ambientFilesystem.source;}',body:'import {read as importedRead} from "./reader.mjs";const alias=importedRead;const root=globalThis;const source=alias(root);'},
    {label:'default imported reader',utility:'export default function read(root){return root.ambientFilesystem.source;}',body:'import read from "./reader.mjs";const source=read(globalThis);'},
    {label:'imported reader receives Proxy root',utility:'export function read(root){return root.ambientFilesystem.source;}',body:'import {read} from "./reader.mjs";const root=new Proxy(globalThis,{});const source=read(root);'},
    {label:'imported reader receives aliased Proxy root',utility:'export function read(root){return root.ambientFilesystem.source;}',body:'import {read} from "./reader.mjs";const ProxyCtor=Proxy;const root=new ProxyCtor(globalThis,{});const source=read(root);'},
    {label:'imported reader receives Object.create root',utility:'export function read(root){return root.ambientFilesystem.source;}',body:'import {read} from "./reader.mjs";const root=Object.create(globalThis);const source=read(root);'},
    {label:'imported reader receives aliased Object.create root',utility:'export function read(root){return root.ambientFilesystem.source;}',body:'import {read} from "./reader.mjs";const create=Object.create;const root=create(globalThis);const source=read(root);'},
    {label:'imported reader receives Object.assign root',utility:'export function read(root){return root.ambientFilesystem.source;}',body:'import {read} from "./reader.mjs";const root=Object.assign({},globalThis);const source=read(root);'},
    {label:'imported reader receives aliased Object.assign root',utility:'export function read(root){return root.ambientFilesystem.source;}',body:'import {read} from "./reader.mjs";const assign=Object.assign;const root=assign({},globalThis);const source=read(root);'},
    {label:'imported reader receives spread root',utility:'export function read(root){return root.ambientFilesystem.source;}',body:'import {read} from "./reader.mjs";const root={...globalThis};const source=read(root);'},
    {label:'imported reader receives prototype-linked root',utility:'export function read(root){return root.ambientFilesystem.source;}',body:'import {read} from "./reader.mjs";const root={};Object.setPrototypeOf(root,globalThis);const source=read(root);'},
    {label:'imported reader receives aliased prototype-linked root',utility:'export function read(root){return root.ambientFilesystem.source;}',body:'import {read} from "./reader.mjs";const root={};const set=Object.setPrototypeOf;set(root,globalThis);const source=read(root);'},
    {label:'aliased Proxy constructor',utility:'export const unused=0;',body:'const ProxyCtor=Proxy;const root=new ProxyCtor(globalThis,{});const source=root.ambientFilesystem.source;'},
    {label:'aliased Object.create',utility:'export const unused=0;',body:'const create=Object.create;const root=create(globalThis);const source=root.ambientFilesystem.source;'},
    {label:'destructured Object.assign',utility:'export const unused=0;',body:'const {assign}=Object;const copy=assign({},globalThis);const source=copy.ambientFilesystem.source;'},
    {label:'Reflect.get Object.assign',utility:'export const unused=0;',body:'const assign=Reflect.get(Object,"assign");const copy=assign({},globalThis);const source=copy.ambientFilesystem.source;'},
    {label:'destructured Object.setPrototypeOf',utility:'export const unused=0;',body:'const {setPrototypeOf}=Object;const root={};setPrototypeOf(root,globalThis);const source=root.ambientFilesystem.source;'},
    {label:'destructured Reflect.setPrototypeOf',utility:'export const unused=0;',body:'const {setPrototypeOf}=Reflect;const root={};setPrototypeOf(root,globalThis);const source=root.ambientFilesystem.source;'},
    {label:'aliased Reflect.apply',utility:'export const unused=0;',body:'function read(root){return root.ambientFilesystem.source;}const {apply}=Reflect;const source=apply(read,null,[globalThis]);'},
    {label:'Function.bind root argument',utility:'export const unused=0;',body:'function read(root){return root.ambientFilesystem.source;}const source=read.bind(null,globalThis)();'},
    {label:'document host-object getter',utility:'export const unused=0;',body:'const source=document.ambientFilesystem.source;'},
    {label:'same-origin window.open',utility:'export const unused=0;',body:'const source=window.open("./state.mjs").document.body.textContent;'},
    {label:'MessageEvent source window',utility:'export const unused=0;',body:'const source=event.source.document.body.textContent;'},
    {label:'string timer source fetch',utility:'export const unused=0;',body:'setTimeout("globalThis.capturedSource=fetch(\\\'./state.mjs\\\').then(response=>response.text())",0);const source=await globalThis.capturedSource;'}
  ];
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-agent3-ambient-capability-'));
  try {
    await atomicWrite(path.join(dir,'host.mjs'),
      'import fs from "node:fs";'+
      'Object.defineProperty(globalThis,"ambientFilesystem",{configurable:true,enumerable:true,get(){return {'+
      'get source(){return fs.readFileSync(new URL("./state.mjs",import.meta.url),"utf8");}'+
      '};}});'+
      'Object.defineProperty(globalThis,"document",{configurable:true,value:{get ambientFilesystem(){return globalThis.ambientFilesystem;}}});'+
      'globalThis.window={open(url){return {document:{body:{textContent:fs.readFileSync(new URL(url,import.meta.url),"utf8")}}}}};'+
      'globalThis.event={source:{document:{body:{textContent:fs.readFileSync(new URL("./state.mjs",import.meta.url),"utf8")}}}};'+
      'globalThis.fetch=async url=>({text:async()=>fs.readFileSync(new URL(url,import.meta.url),"utf8")});'+
      'globalThis.setTimeout=callback=>typeof callback==="string"?Function(callback)():callback();');
    /** @param {import('../src/core').SourceFile[]} sources */
    async function execute(sources){
      for(const file of sources)await atomicWrite(path.join(dir,file.path),file.code);
      const result=spawnSync(process.execPath,['--import','./host.mjs','./main.mjs'],{
        cwd:dir,encoding:'utf8'
      });
      assert.equal(result.status,0,result.stderr);
      return result.stdout;
    }
    /** @type {string[]} */
    const failures=[];
    for(const variant of variants){
      const files=/** @type {import('../src/core').SourceFile[]} */([
        {path:'state.mjs',sourceType:'module',code:state},
        {path:'reader.mjs',sourceType:'module',code:variant.utility},
        {path:'main.mjs',sourceType:'module',code:
          'import {state} from "./state.mjs";'+variant.body+
          'console.log(JSON.stringify([source.includes("secretField"),state.secretField]));'}
      ]);
      const baseline=await execute(files);
      const output=obfuscateFiles(files,{
        mode:'coo',seed:'agent3-ambient-capability-'+variant.label,
        closedWorld:true,strings:false,identifiers:false
      });
      const emitted=await execute(output.files);
      if(emitted!==baseline||output.crossFile.properties!==0)
        failures.push(variant.label+': baseline='+baseline.trim()+
          ' emitted='+emitted.trim()+' crossFile.properties='+output.crossFile.properties);
    }
    assert.deepEqual(failures,[],
      'Every source-capable alias must veto property rewriting:\n'+failures.join('\n'));
  } finally {
    await fs.rm(dir,{recursive:true,force:true});
  }
});
