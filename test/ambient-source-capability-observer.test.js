'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const {parse,observesDistributedSource,observesFunctionSource}=require('../src/ast');

/**
 * @param {string} source
 * @param {'script'|'module'|'commonjs'} [sourceType]
 * @param {string[]} [trustedAmbientGlobals]
 * @returns {boolean}
 */
function observes(source,sourceType='module',trustedAmbientGlobals=[]) {
  return observesDistributedSource(parse(source,sourceType),new Map(),new Set(trustedAmbientGlobals));
}

test('unlisted free ambient identifiers are source-observation capabilities',()=>{
  for(const source of [
    'const source=ambientFilesystem.source;',
    'function read(){return ambientFilesystem.source;}',
    'const reader=ambientFilesystem;reader.source;',
    'const {source}=ambientFilesystem;',
    'ambientFilesystem();',
    'readSource();',
  ])assert.equal(observes(source),true,source);
});

test('nested local shadows do not hide a free ambient source capability elsewhere',()=>{
  for(const source of [
    'function local(ambientFilesystem){return ambientFilesystem.source;}ambientFilesystem.source;',
    '{const ambientFilesystem={source:"local"};ambientFilesystem.source;}ambientFilesystem.source;',
    'function local(){const ambientFilesystem={source:"local"};ambientFilesystem.source;}ambientFilesystem.source;'
  ])assert.equal(observes(source),true,source);
});

test('re-export specifier names are not treated as runtime global references',()=>{
  assert.equal(observes('export {runSession} from "./state.mjs";'),false);
  assert.equal(observes('export {runSession as start} from "./state.mjs";'),false);
  assert.equal(observes('const runSession=()=>1;export {runSession as start};'),false);
});

test('lexically bound local names are not mistaken for ambient globals',()=>{
  for(const source of [
    'const ambientFilesystem={source:"local"};console.log(ambientFilesystem.source);',
    'function read(ambientFilesystem){return ambientFilesystem.source;}',
    'function read(){const ambientFilesystem={source:"local"};return ambientFilesystem.source;}',
    'function read(){var ambientFilesystem={source:"local"};return ambientFilesystem.source;}',
    'function read(){ {let ambientFilesystem={source:"local"};ambientFilesystem.source;}return 1;}',
    'const read=({ambientFilesystem})=>ambientFilesystem.source;',
    'function read({ambientFilesystem}){return ambientFilesystem.source;}',
    'try{}catch(ambientFilesystem){ambientFilesystem.source;}',
    'for(let ambientFilesystem of []){ambientFilesystem.source;}',
    'class Reader{read(ambientFilesystem){return ambientFilesystem.source;}}'
  ])assert.equal(observes(source),false,source);
});

test('global-object properties outside the standard ambient set fail closed',()=>{
  for(const source of [
    'globalThis.ambientFilesystem.source;',
    'globalThis.globalThis.ambientFilesystem.source;',
    'const root=globalThis;root.globalThis.ambientFilesystem.source;',
    'globalThis["ambientFilesystem"].source;',
    'const key="ambientFilesystem";globalThis[key].source;',
    'const root=globalThis;root.ambientFilesystem.source;',
    'const root=globalThis;function read(){return root.ambientFilesystem.source;}',
    'const root=window;root.ambientFilesystem.source;',
    'const root=globalThis.window;root.ambientFilesystem.source;',
    'const {window:root}=globalThis;root.ambientFilesystem.source;',
    'const {ambientFilesystem:reader}=globalThis;reader.source;',
    'const reader=Reflect.get(globalThis,"ambientFilesystem");reader.source;',
    'const reader=Object.getOwnPropertyDescriptor(globalThis,"ambientFilesystem").value;reader.source;',
    'Object.keys(globalThis);',
    'Reflect.ownKeys(globalThis);'
  ])assert.equal(observes(source),true,source);
});

test('lexically shadowed global-object names remain local',()=>{
  for(const source of [
    'const globalThis={ambientFilesystem:{source:"local"}};globalThis.ambientFilesystem.source;',
    'function read(globalThis){return globalThis.ambientFilesystem.source;}',
    'function read(window){return window.ambientFilesystem.source;}',
    'const root=globalThis;function read(root){return root.ambientFilesystem.source;}',
    'const root=globalThis;{const root={};root.ambientFilesystem.source;}',
    'const root=globalThis;function read(){const root={};return root.ambientFilesystem?.source;}'
  ])assert.equal(observes(source),false,source);
});

test('custom ambient names require an explicit trust declaration',()=>{
  assert.equal(observes('globalThis.appTag;'),true);
  assert.equal(observes('globalThis.appTag;','module',['appTag']),false);
  assert.equal(observes('const source=ambientFilesystem.source;','module',['ambientFilesystem']),false);
});

test('standard global properties and ordinary local object reads remain eligible',()=>{
  for(const source of [
    'console.log(JSON.stringify(Math.max(1,2)));',
    'const key="Math";globalThis[key].max(1,2);',
    'globalThis.Math.max(1,2);',
    'globalThis.performance.now();',
    'const state={secretField:23};console.log(state.secretField);',
    'const key="Math";console.log(globalThis[key]);'
  ])assert.equal(observes(source),false,source);
});


test('explicitly trusted app globals do not become source observers in the statement-flow graph',()=>{
  const source='import {route} from "./math.mjs";'+
    'export function runSession(seed,events,host){'+
    'const hostKeys=Object.keys(host);const history=[];const callTrace=[];'+
    'let accumulator=seed;for(const event of events){'+
    'const result=route(accumulator,event.value);accumulator=Number(result);'+
    'history.push({kind:event.kind,value:accumulator});'+
    'host.emit(tag=>callTrace.push(tag));}'+
    'return {accumulator,hostKeys,history,callTrace,hostTag:globalThis.appTag};}';
  const ast=parse(source,'module');
  assert.equal(observesDistributedSource(ast,new Map(),new Set(['appTag'])),false,
    'distributed source observer');
  assert.equal(observesFunctionSource(ast),false,'function source observer');
});


test('all exact statement-flow compact-app modules remain outside source observation when appTag is trusted',()=>{
  const math=[
    'export function route(value,kind,notify){',
    'var x=value|0;','var y=Math.imul(x,31)|0;','var z=(y^0x45d9f3b)|0;',
    'if(kind==="up"){notify("up");x=(x+13)|0;x=(x^71)|0;x=(x+37)|0;y=(y-x)|0;y=(y^0x1f1f)|0;y=(y+143)|0;}',
    'else if(kind==="down"){notify("down");x=(x-29)|0;x=(x^19)|0;x=(x+53)|0;y=(y+x)|0;y=(y^0x3333)|0;y=(y-113)|0;}',
    'else{notify("flat");x=(x^11)|0;x=(x+83)|0;y=(y-x)|0;y=(y^0x7777)|0;y=(y+67)|0;}',
    'var t=(x^y^z)|0;t=(Math.imul(t,73)+131)|0;t=(t^0x12345)|0;return t|0;}'
  ].join('\n');
  const state=[
    'import {route} from "./math.mjs";',
    'export function runSession(seed,events,host){',
    'let accumulator=seed|0;','const history=[];','const hostKeys=Object.keys(host).sort();',
    'for(const event of events){','const reflected=Object.keys(event).sort();',
    'const amount=Number(event.amount);','const callTrace=[];',
    'const transformed=route((accumulator+amount)|0,event.kind,tag=>{',
    'callTrace.push(tag);','host.emit(tag,reflected);','});',
    'accumulator=(Math.imul(accumulator^transformed,16777619)+event.kind.length)|0;',
    'history.push({result:transformed,keys:reflected,calls:callTrace});','}',
    'return JSON.stringify({accumulator,history,hostKeys,hostTag:globalThis.appTag});','}'
  ].join('\n');
  const entry='export {runSession} from "./state.mjs";';
  for(const [path,source] of [['math.mjs',math],['state.mjs',state],['entry.mjs',entry]]) {
    const ast=parse(source,'module');
    assert.equal(observesDistributedSource(ast,new Map(),new Set(['appTag'])),false,
      path+' distributed source observer');
    assert.equal(observesFunctionSource(ast),false,path+' function source observer');
  }
});

test('local function formals inherit global-root provenance from direct callers',()=>{
  const sources=[
    'const read=root=>root.ambientFilesystem.source;read(globalThis);',
    'const read=function(root){return root.ambientFilesystem.source;};read(globalThis);',
    'const read=root=>root.ambientFilesystem.source;const alias=read;alias(globalThis);',
    'const read=root=>root.ambientFilesystem.source;const alias=read;const alias2=alias;alias2(globalThis);',
    'function read(root){return root.ambientFilesystem.source;}read(globalThis);',
    'function Reader(root){return root.ambientFilesystem.source;}new Reader(globalThis);',
    'function read(root=globalThis){return root.ambientFilesystem.source;}read();',
    'function read(first,root){return root.ambientFilesystem.source;}read.apply(null,[,globalThis]);',
    'function read(...roots){return roots[1].ambientFilesystem.source;}read(7,globalThis);',
    'function read(root){const {ambientFilesystem}=root;return ambientFilesystem.source;}read(globalThis);',
    'function read(root){let reader;({ambientFilesystem:reader}=root);return reader.source;}read(globalThis);',
    'function read({ambientFilesystem}){return ambientFilesystem.source;}read(globalThis);',
    'const read=root=>root.ambientFilesystem.source;const alias=read;alias(globalThis);',
    'function read(root){return root.ambientFilesystem.source;}function relay(value){read(value);}relay(globalThis);',
    'function read(root){return root.ambientFilesystem.source;}read.call(null,globalThis);',
    'function read(root){return root.ambientFilesystem.source;}read.apply(null,[globalThis]);',
    'function read(root){return root.ambientFilesystem.source;}Reflect.apply(read,null,[globalThis]);'
  ];
  const failures=sources.filter(source=>!observes(source));
  assert.deepEqual(failures,[],'Untracked local function aliases must preserve ambient-root provenance: '+failures.join(' | '));
  assert.equal(observes(
    'function read(root){return root.ambientFilesystem.source;}read({ambientFilesystem:{source:"local"}});'
  ),false);
  assert.equal(observes(
    'function read(root){return root.ambientFilesystem.source;}read(globalThis);',
    'module',['ambientFilesystem']
  ),false);
});

test('unknown global-object destructuring invokes an untrusted getter',()=>{
  for(const source of [
    'const {ambientFilesystem}=globalThis;ambientFilesystem.source;',
    'const {ambientFilesystem:reader}=globalThis;reader.source;',
    'const {...all}=globalThis;void all;'
  ])assert.equal(observes(source),true,source);
});

test('exact trusted ambient name permits only that destructured host value',()=>{
  const source='const {ambientFilesystem}=globalThis;ambientFilesystem.source;';
  assert.equal(observes(source,'module',['ambientFilesystem']),false);
  assert.equal(observes(source,'module',['otherHostValue']),true);
});

test('global roots remain source-capable through this, proxies, prototypes, and object copies',()=>{
  for(const [source,sourceType] of [
    ['this.ambientFilesystem.source;','script'],
    ['const root=new Proxy(globalThis,{});root.ambientFilesystem.source;','module'],
    ['const root=Proxy.revocable(globalThis,{}).proxy;root.ambientFilesystem.source;','module'],
    ['const root=Object.create(globalThis);root.ambientFilesystem.source;','module'],
    ['const root={};Object.setPrototypeOf(root,globalThis);root.ambientFilesystem.source;','module'],
    ['const root={};Reflect.setPrototypeOf(root,globalThis);root.ambientFilesystem.source;','module'],
    ['const copy={...globalThis};copy.ambientFilesystem.source;','module'],
    ['const copy=Object.assign({},globalThis);copy.ambientFilesystem.source;','module'],
    ['Object.assign({},globalThis);','module'],
    ['const assign=Object.assign;assign({},globalThis);','module']
  ])assert.equal(observes(source,sourceType),true,source);
});

test('ordinary object copies and module-top-level this remain eligible',()=>{
  for(const [source,sourceType] of [
    ['const root={};root.ambientFilesystem.source;','module'],
    ['const root=Object.create({});root.ambientFilesystem.source;','module'],
    ['const copy={...{known:1}};copy.known;','module'],
    ['const assign=Object.assign;assign({}, {known:1});','module'],
    ['const root={};Object.setPrototypeOf(root,{});root.known;','module'],
    ['const read=()=>this;','module']
  ])assert.equal(observes(source,sourceType),false,source);
});

test('dynamic scope remains a source-observation veto',()=>{
  assert.equal(observes('with(globalThis){ambientFilesystem.source;}', 'script'),true);
  assert.equal(observes('eval("globalThis.ambientFilesystem.source");'),true);
});


test('string-valued browser timers and same-origin window.open are source readers',()=>{
  const probes=[
    'setTimeout("fetch(\\"./state.mjs\\").then(response=>response.text())",0);',
    'setInterval("fetch(\\"./state.mjs\\").then(response=>response.text())",1000);',
    'const later=setTimeout;later("fetch(\\"./state.mjs\\").then(response=>response.text())",0);',
    'window.open("./state.mjs").document.body.textContent;',
    'const openSource=window.open;openSource("./state.mjs").document.body.textContent;',
    'event.source.document.body.textContent;'
  ];
  const failures=probes.filter(source=>!observes(source));
  assert.deepEqual(failures,[],'String timers and same-origin window access must fail closed: '+failures.join(' | '));
});


test('known host objects cannot silently grow custom source-reader properties',()=>{
  const probes=[
    'document.ambientFilesystem.source;',
    'navigator.ambientFilesystem.source;',
    'performance.ambientFilesystem.source;',
    'localStorage.ambientFilesystem.source;',
    'Object.ambientFilesystem.source;',
    'Math.ambientFilesystem.source;',
    'event.source.document.body.textContent;'
  ];
  const failures=probes.filter(source=>!observes(source));
  assert.deepEqual(failures,[],'Unknown properties on host objects must fail closed: '+failures.join(' | '));
});

test('explicitly trusted ambient property keeps a narrow formal destructure eligible',()=>{
  const source="function probe({['UNRELATED_FIXTURE']:x}){void x;}probe(globalThis);";
  assert.equal(observes(source,'module',['UNRELATED_FIXTURE']),false);
  assert.equal(observes('document.ambientFilesystem.source;','module',['ambientFilesystem']),false);
  assert.equal(observes(
    'document.title;navigator.userAgent;performance.now();localStorage.getItem("k");Object.keys({x:1});Math.max(1,2);'
  ),false);
});
