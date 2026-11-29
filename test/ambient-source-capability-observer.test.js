'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const {parse,observesDistributedSource,observesFunctionSource}=require('../src/ast');

/**
 * @param {string} source
 * @param {'script'|'module'|'commonjs'} [sourceType]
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
    'readSource();'
  ])assert.equal(observes(source),true,source);
});

test('nested local shadows do not hide a free ambient source capability elsewhere',()=>{
  for(const source of [
    'function local(ambientFilesystem){return ambientFilesystem.source;}ambientFilesystem.source;',
    '{const ambientFilesystem={source:"local"};ambientFilesystem.source;}ambientFilesystem.source;',
    'function local(){const ambientFilesystem={source:"local"};ambientFilesystem.source;}ambientFilesystem.source;'
  ])assert.equal(observes(source),true,source);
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


test('all statement-flow compact-app modules remain outside source observation when appTag is trusted',()=>{
  const files=[
    ['math.mjs','export function route(seed,value){return Math.imul(seed^Number(value),0x45d9f3b); }'],
    ['state.mjs','import {route} from "./math.mjs";'+
      'export function runSession(seed,events,host){'+
      'const hostKeys=Object.keys(host);const history=[];const callTrace=[];'+
      'let accumulator=seed;for(const event of events){'+
      'const result=route(accumulator,event.value);accumulator=Number(result);'+
      'history.push({kind:event.kind,value:accumulator});'+
      'host.emit(tag=>callTrace.push(tag));}'+
      'return {accumulator,hostKeys,history,callTrace,hostTag:globalThis.appTag};}'],
    ['entry.mjs','import {runSession} from "./state.mjs";'+
      'const result=runSession(7,[{kind:"alpha",value:3},{kind:"beta",value:5}],{'+
      'emit(tag){return tag;}});'+
      'console.log(JSON.stringify([result.accumulator,result.hostKeys,result.history,'+
      'result.callTrace,result.hostTag]));']
  ];
  for(const [path,source] of files) {
    const ast=parse(source,'module');
    assert.equal(observesDistributedSource(ast,new Map(),new Set(['appTag'])),false,
      path+' distributed source observer');
    assert.equal(observesFunctionSource(ast),false,path+' function source observer');
  }
});

test('dynamic scope remains a source-observation veto',()=>{
  assert.equal(observes('with(globalThis){ambientFilesystem.source;}', 'script'),true);
  assert.equal(observes('eval("globalThis.ambientFilesystem.source");'),true);
});
