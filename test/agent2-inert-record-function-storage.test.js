'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const vm=require('node:vm');
const {test}=require('node:test');
const {obfuscateFiles}=require('../src');

/** @type {{name:string,source:string,sourceType?:'module'|'script',observesSource:boolean,shouldRename:boolean,answer:number}[]} */
const variants=[
  {
    name:'null-prototype-private-record',
    source:[
      'const record={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'record.title=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:true,
    answer:17
  },
  {
    name:'own-title-data-private-record',
    source:[
      'const record={title:""};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'record.title=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:true,
    answer:17
  },
  {
    name:'classic-script-record-is-not-module-private',
    source:[
      'const record={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'record.title=hidden;',
      'globalThis.answer=hidden(1);'
    ].join('\n'),
    sourceType:'script',
    observesSource:false,
    shouldRename:false,
    answer:17
  },
  {
    name:'inherited-title-setter-is-source-observer',
    source:[
      'const record={};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'record.title=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:true,
    shouldRename:false,
    answer:17
  },
  {
    name:'escaped-record-is-not-private',
    source:[
      'const record={__proto__:null};',
      'globalThis.exposedRecord=record;',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'record.title=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:true,
    shouldRename:false,
    answer:17
  },
  {
    name:'record-read-observes-function-source',
    source:[
      'const record={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'record.title=hidden;',
      'globalThis.observedSource=record.title.toString();',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:true,
    shouldRename:false,
    answer:17
  }
];
const runner=[
  'Object.defineProperty(Object.prototype,"title",{',
  '  configurable:true,',
  '  set(value){globalThis.observedSource=String(value);}',
  '});',
  'const loaded=await import("./case.mjs");',
  'const answer=typeof loaded.sample==="function"?loaded.sample():globalThis.answer;',
  'const source=globalThis.observedSource??',
  '  (globalThis.exposedRecord?.title?.toString?.()??null);',
  'process.stdout.write(JSON.stringify({answer,source})+"\\n");'
].join('\n');
/** @param {string} code @returns {{answer:number,source:string|null}} */
function execute(code){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'obfs-agent2-inert-record-'));
  try{
    fs.writeFileSync(path.join(dir,'case.mjs'),code);
    fs.writeFileSync(path.join(dir,'runner.mjs'),runner);
    const result=spawnSync(process.execPath,[path.join(dir,'runner.mjs')],{
      cwd:dir,encoding:'utf8',timeout:15000
    });
    assert.equal(result.status,0,result.stderr||result.error?.message);
    return JSON.parse(result.stdout);
  }finally{
    fs.rmSync(dir,{force:true,recursive:true});
  }
}
for(const item of variants){
  test('private function storage proof: '+item.name,()=>{
    const baseline=execute(item.source);
    assert.equal(baseline.answer,item.answer);
    assert.equal(typeof baseline.source==='string',item.observesSource);
    const evidence=[];
    for(const mode of ['coo','sco','sno']){
      const output=obfuscateFiles([{
        path:'case.mjs',sourceType:item.sourceType??'module',code:item.source
      }],{
        mode,seed:'agent2-inert-record-'+item.name+'-'+mode,
        closedWorld:true,identifiers:false,properties:true,strings:false
      }).files[0];
      const emitted=execute(String(output.code));
      assert.deepEqual(emitted,baseline,mode+' native/emitted');
      if(!item.shouldRename){
        assert.equal(output.metrics.properties,0,
          'an escaped, read, or inherited-setter record must not admit function source changes');
      }else{
        assert.ok(output.metrics.properties>0,
          'function stored only in a private inert record must not suppress closed owner-field renaming');
      }
      evidence.push({mode,properties:output.metrics.properties});
    }
    console.log('INERT_RECORD_FUNCTION_STORAGE '+
      JSON.stringify({name:item.name,baseline,evidence}));
  });
}


/**
 * Execute classic scripts in one shared global lexical environment.
 * @param {string[]} sources
 * @returns {{answer:number,source:string}}
 */
function executeSharedScripts(sources){
  const context=vm.createContext({});
  for(const source of sources)vm.runInContext(source,context);
  return {answer:context.answer,source:context.observedSource};
}

test('classic sibling script source observer vetoes private-function rewrite',()=>{
  const sources=[
    [
      'const payload={answer:7};',
      'function hidden(){return payload.answer;}',
      'globalThis.answer=hidden();'
    ].join('\n'),
    'globalThis.observedSource=hidden.toString();'
  ];
  const baseline=executeSharedScripts(sources);
  assert.equal(baseline.answer,7);
  assert.match(baseline.source,/payload\\.answer/u);
  const output=obfuscateFiles(sources.map((code,index)=>({
    path:index===0?'first.js':'second.js',sourceType:'script',code
  })),{
    mode:'coo',seed:'agent2-classic-shared-source-observer',
    closedWorld:true,identifiers:false,properties:true,strings:false
  });
  const emitted=executeSharedScripts(output.files.map(file=>String(file.code)));
  assert.deepEqual(emitted,baseline);
});
