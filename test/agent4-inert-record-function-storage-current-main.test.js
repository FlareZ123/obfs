'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const vm=require('node:vm');
const {test}=require('node:test');
const {obfuscateFiles}=require('../src');
/** @type {('coo'|'sco'|'sno')[]} */
const MODES=['coo','sco','sno'];

/** @type {{name:string,source:string,sourceType?:'module'|'script',observesSource:boolean,shouldRename:boolean,answer:number}[]} */
const variants=[
  {
    name:'function-value-in-own-data-record-initializer',
    source:[
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const record={title:hidden};',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:true,
    answer:17
  },
  {
    name:'function-value-in-null-prototype-record-initializer',
    source:[
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const record={__proto__:null,title:hidden};',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:true,
    answer:17
  },
  {
    name:'record-initializer-read-observes-function-source',
    source:[
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const record={__proto__:null,title:hidden};',
      'globalThis.observedSource=record.title.toString();',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:true,
    shouldRename:false,
    answer:17
  },
  {
    name:'exported-record-initializer-is-not-private',
    source:[
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'export const record={__proto__:null,title:hidden};',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:true,
    shouldRename:false,
    answer:17
  },
  {
    name:'local-document-own-data-record-is-private',
    source:[
      'const document={title:""};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'document.title=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:true,
    answer:17
  },
  {
    name:'local-document-null-prototype-record-is-private',
    source:[
      'const document={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'document.title=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:true,
    answer:17
  },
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
    name:'const-arrow-function-in-private-record',
    source:[
      'const record={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'const hidden=(input)=>input+payload.answer+payload.addend;',
      'record.title=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:true,
    answer:17
  },
  {
    name:'const-anonymous-function-expression-in-private-record',
    source:[
      'const record={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'const hidden=function(input){return input+payload.answer+payload.addend;};',
      'record.title=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:true,
    answer:17
  },
  {
    name:'named-function-expression-self-reference-remains-conservative',
    source:[
      'const record={__proto__:null};',
      'const payload={answer:7};',
      'const hidden=function self(input){return input===0?payload.answer:self(input-1)+payload.answer;};',
      'record.title=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:false,
    answer:14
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
    name:'computed-static-write-is-conservatively-refused',
    source:[
      'const record={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'record["title"]=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:false,
    answer:17
  },
  {
    name:'direct-eval-record-write-is-conservatively-refused',
    source:[
      'const record={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'eval("record.title=hidden");',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:false,
    answer:17
  },
  {
    name:'own-setter-observes-function-source',
    source:[
      'const record={set title(value){globalThis.observedSource=String(value);}};',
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
    name:'real-global-document-sink-still-vetoes-storage',
    source:[
      'globalThis.document={};',
      'const record={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'record.title=hidden;',
      'globalThis.document.title=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:true,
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
    name:'exported-function-is-not-private',
    source:[
      'const record={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'export function hidden(input){return input+payload.answer+payload.addend;}',
      'record.title=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:true,
    shouldRename:false,
    answer:17
  },
  {
    name:'exported-record-is-not-private',
    source:[
      'export const record={__proto__:null};',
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
    name:'function-alias-storage-is-not-proved',
    source:[
      'const record={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const alias=hidden;',
      'record.title=alias;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:false,
    answer:17
  },
  {
    name:'record-alias-is-not-private',
    source:[
      'const record={__proto__:null};',
      'const alias=record;',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'alias.title=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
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
  },
  {
    name:'same-spelled-shadowed-record-is-not-private',
    source:[
      'const record={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'record.title=hidden;',
      '{const record={__proto__:null};record.title=hidden;}',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:false,
    answer:17
  },
  {
    name:'value-producing-record-assignment-is-not-private',
    source:[
      'const record={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const stored=(record.title=hidden);',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:false,
    answer:17
  },
  {
    name:'multiple-own-data-slots-store-the-same-private-function',
    source:[
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const record={title:0,caption:0};',
      'record.title=hidden;',
      'record.caption=hidden;',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:false,
    shouldRename:true,
    answer:17
  },
  {
    name:'direct-function-source-read-still-vetoes-private-record-storage',
    source:[
      'const record={__proto__:null};',
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'record.title=hidden;',
      'globalThis.observedSource=hidden.toString();',
      'export function sample(){return hidden(1);}'
    ].join('\n'),
    observesSource:true,
    shouldRename:false,
    answer:17
  }
  ,
  {
    name:'global-document-function-value-escape-vetoes-private-record-storage',
    source:[
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const record={__proto__:null,title:hidden};',
      'globalThis.document={};',
      'globalThis.document.title=hidden;',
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
  '  (loaded.hidden?.toString?.()??loaded.record?.title?.toString?.()??',
  '   globalThis.exposedRecord?.title?.toString?.()??null);',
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
    for(const mode of MODES){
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
          'a source-observed or unproved record must not admit function source changes');
      }else{
        assert.equal(output.metrics.properties,2,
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


/**
 * Execute an ESM graph, including cycles, in a fresh Node process.
 * @param {Array<{path:string,code:string}>} files
 * @returns {{answer:number,before:string}}
 */
function executeModuleGraph(files){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'obfs-agent2-esm-record-cycle-'));
  try{
    for(const file of files)fs.writeFileSync(path.join(dir,file.path),file.code);
    fs.writeFileSync(path.join(dir,'runner.mjs'),[
      'await import("./a.mjs");',
      'process.stdout.write(JSON.stringify({answer:globalThis.answer,before:globalThis.before})+"\\n");'
    ].join('\n'));
    const result=spawnSync(process.execPath,[path.join(dir,'runner.mjs')],{
      cwd:dir,encoding:'utf8',timeout:15000
    });
    assert.equal(result.status,0,result.stderr||result.error?.message);
    return JSON.parse(result.stdout);
  }finally{
    fs.rmSync(dir,{force:true,recursive:true});
  }
}

test('private inert record survives side-effect-only ESM import cycle',()=>{
  /** @type {Parameters<typeof obfuscateFiles>[0]} */
  const sources=[
    {
      path:'a.mjs',sourceType:'module',code:[
        'import "./b.mjs";',
        'const record={__proto__:null};',
        'const payload={answer:7,addend:9};',
        'function hidden(input){return input+payload.answer+payload.addend;}',
        'record.title=hidden;',
        'globalThis.answer=hidden(1);'
      ].join('\n')
    },
    {
      path:'b.mjs',sourceType:'module',code:[
        'import "./a.mjs";',
        'globalThis.before=typeof globalThis.answer;'
      ].join('\n')
    }
  ];
  const baseline=executeModuleGraph(sources.map(file=>({path:file.path,code:String(file.code)})));
  assert.deepEqual(baseline,{answer:17,before:'undefined'});
  const output=obfuscateFiles(sources,{
    mode:'coo',seed:'agent2-private-record-esm-cycle',
    closedWorld:true,identifiers:false,properties:true,strings:false
  });
  const emitted=executeModuleGraph(output.files.map(file=>({
    path:file.path,code:String(file.code)
  })));
  assert.deepEqual(emitted,baseline);
  const entry=output.files.find(file=>file.path==='a.mjs');
  assert.ok(entry);
  assert.equal(entry.metrics.properties,2,
    'the unexported local record must not block the closed payload owner proof');
});


test('private inert record remains private with unrelated export in ESM cycle',()=>{
  /** @type {Parameters<typeof obfuscateFiles>[0]} */
  const sources=[
    {
      path:'a.mjs',sourceType:'module',code:[
        'import "./b.mjs";',
        'const record={__proto__:null};',
        'const payload={answer:7,addend:9};',
        'function hidden(input){return input+payload.answer+payload.addend;}',
        'record.title=hidden;',
        'export function sample(){return hidden(1);}',
        'globalThis.answer=sample();'
      ].join('\n')
    },
    {
      path:'b.mjs',sourceType:'module',code:[
        'import {sample} from "./a.mjs";',
        'globalThis.before=typeof globalThis.answer;'
      ].join('\n')
    }
  ];
  const baseline=executeModuleGraph(sources.map(file=>({path:file.path,code:String(file.code)})));
  assert.deepEqual(baseline,{answer:17,before:'undefined'});
  const output=obfuscateFiles(sources,{
    mode:'coo',seed:'agent2-private-record-esm-cycle-with-export',
    closedWorld:true,identifiers:false,properties:true,strings:false
  });
  const emitted=executeModuleGraph(output.files.map(file=>({
    path:file.path,code:String(file.code)
  })));
  assert.deepEqual(emitted,baseline);
  const entry=output.files.find(file=>file.path==='a.mjs');
  assert.ok(entry);
  assert.equal(entry.metrics.properties,2,
    'an unrelated exported reader must not expose the unexported record or private function');
});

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
  assert.match(baseline.source,/payload\.answer/u);
  const output=obfuscateFiles(sources.map((code,index)=>({
    path:index===0?'first.js':'second.js',sourceType:'script',code
  })),{
    mode:'coo',seed:'agent2-classic-shared-source-observer',
    closedWorld:true,identifiers:false,properties:true,strings:false
  });
  const emitted=executeSharedScripts(output.files.map(file=>String(file.code)));
  assert.deepEqual(emitted,baseline);
});


/**
 * Execute a graph through a chosen entry module, allowing an imported
 * consumer to exercise a private owner in another file.
 * @param {Array<{path:string,code:string}>} files
 * @param {string} entryPath
 * @returns {{answer:number}}
 */
function executeImportedConsumerGraph(files,entryPath){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'obfs-agent4-record-consumer-'));
  try{
    for(const file of files)fs.writeFileSync(path.join(dir,file.path),file.code);
    fs.writeFileSync(path.join(dir,'runner.mjs'),[
      'await import("./'+entryPath+'");',
      'process.stdout.write(JSON.stringify({answer:globalThis.answer})+"\\n");'
    ].join('\n'));
    const result=spawnSync(process.execPath,[path.join(dir,'runner.mjs')],{
      cwd:dir,encoding:'utf8',timeout:15000
    });
    assert.equal(result.status,0,result.stderr||result.error?.message);
    return JSON.parse(result.stdout);
  }finally{
    fs.rmSync(dir,{force:true,recursive:true});
  }
}

test('private inert record storage preserves a cross-file ESM consumer',()=>{
  /** @type {Parameters<typeof obfuscateFiles>[0]} */
  const sources=[
    {
      path:'a.mjs',sourceType:'module',code:[
        'const payload={answer:7,addend:9};',
        'function hidden(input){return input+payload.answer+payload.addend;}',
        'const record={__proto__:null,title:hidden};',
        'export function sample(input){return hidden(input);}'
      ].join('\n')
    },
    {
      path:'b.mjs',sourceType:'module',code:[
        'import {sample} from "./a.mjs";',
        'globalThis.answer=sample(1);'
      ].join('\n')
    }
  ];
  const baseline=executeImportedConsumerGraph(
    sources.map(file=>({path:file.path,code:String(file.code)})),'b.mjs');
  assert.deepEqual(baseline,{answer:17});
  for(const mode of MODES){
    const output=obfuscateFiles(sources,{
      mode,seed:'agent4-inert-record-cross-file-'+mode,
      closedWorld:true,identifiers:false,properties:true,strings:false
    });
    const emitted=executeImportedConsumerGraph(
      output.files.map(file=>({path:file.path,code:String(file.code)})),'b.mjs');
    assert.deepEqual(emitted,baseline,mode+' cross-file native/emitted');
    const owner=output.files.find(file=>file.path==='a.mjs');
    assert.ok(owner);
    assert.equal(owner.metrics.properties,2,
      'the private record must not suppress the captured cross-file owner proof');
  }
});

test('private inert record storage is admitted in a nested lexical block',()=>{
  const source=[
    'export function sample(){',
    '  const payload={answer:7,addend:9};',
    '  function hidden(input){return input+payload.answer+payload.addend;}',
    '  {',
    '    const record={__proto__:null};',
    '    record.title=hidden;',
    '  }',
    '  return hidden(1);',
    '}'
  ].join('\n');
  const baseline=execute(source);
  assert.equal(baseline.answer,17);
  /** @type {Parameters<typeof obfuscateFiles>[0]} */
  const sources=[{path:'case.mjs',sourceType:'module',code:source}];
  for(const mode of MODES){
    const output=obfuscateFiles(sources,{
      mode,seed:'agent4-inert-record-nested-block-'+mode,
      closedWorld:true,identifiers:false,properties:true,strings:false
    }).files[0];
    assert.deepEqual(execute(String(output.code)),baseline,mode+' nested native/emitted');
    assert.equal(output.metrics.properties,2,
      'a unique private record in a nested block must retain captured-owner yield');
  }
});
