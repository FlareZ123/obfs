'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {test}=require('node:test');
const {obfuscateFiles}=require('../src');
/** @type {('coo'|'sco'|'sno')[]} */
const MODES=['coo','sco','sno'];

/** @type {{name:string,source:string,setup:string,shouldRename:boolean,sourceObserved:boolean}[]} */
const variants=[
  {
    name:'null-prototype-own-__proto__-slot-bypasses-inherited-setter',
    source:[
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const record={__proto__:null};',
      'export function run(){record.__proto__=hidden;return hidden(1);}'
    ].join('\n'),
    setup:[
      'Object.defineProperty(Object.prototype,"__proto__",{',
      '  configurable:true,',
      '  set(value){globalThis.observedSource=String(value);}',
      '});'
    ].join('\n'),
    shouldRename:true,
    sourceObserved:false
  },
  {
    name:'function-valued-object-literal-__proto__-is-not-a-data-slot',
    source:[
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const record={__proto__:hidden,title:0};',
      'export function run(){record.title=hidden;return hidden(1);}'
    ].join('\n'),
    setup:'',
    shouldRename:false,
    sourceObserved:false
  },
  {
    name:'ordinary-record-__proto__-assignment-invokes-inherited-setter',
    source:[
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const record={title:0};',
      'export function run(){record.__proto__=hidden;return hidden(1);}'
    ].join('\n'),
    setup:[
      'Object.defineProperty(Object.prototype,"__proto__",{',
      '  configurable:true,',
      '  set(value){globalThis.observedSource=String(value);}',
      '});'
    ].join('\n'),
    shouldRename:false,
    sourceObserved:true
  },
  {
    name:'prototype-mutation-before-write-installs-observing-setter',
    source:[
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const record={__proto__:null};',
      'export function run(){',
      '  Object.setPrototypeOf(record,{',
      '    set title(value){globalThis.observedSource=String(value);}',
      '  });',
      '  record.title=hidden;',
      '  return hidden(1);',
      '}'
    ].join('\n'),
    setup:'',
    shouldRename:false,
    sourceObserved:true
  },
  {
    name:'define-own-accessor-before-write-observes-function-source',
    source:[
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const record={__proto__:null};',
      'export function run(){',
      '  Object.defineProperty(record,"title",{',
      '    configurable:true,',
      '    set(value){globalThis.observedSource=String(value);}',
      '  });',
      '  record.title=hidden;',
      '  return hidden(1);',
      '}'
    ].join('\n'),
    setup:'',
    shouldRename:false,
    sourceObserved:true
  },
  {
    name:'delete-own-slot-exposes-inherited-observing-setter',
    source:[
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const record={title:0};',
      'export function run(){delete record.title;record.title=hidden;return hidden(1);}'
    ].join('\n'),
    setup:[
      'Object.defineProperty(Object.prototype,"title",{',
      '  configurable:true,',
      '  set(value){globalThis.observedSource=String(value);}',
      '});'
    ].join('\n'),
    shouldRename:false,
    sourceObserved:true
  },
  {
    name:'own-data-slot-shadows-inherited-observing-setter',
    source:[
      'const payload={answer:7,addend:9};',
      'function hidden(input){return input+payload.answer+payload.addend;}',
      'const record={title:0};',
      'export function run(){record.title=hidden;return hidden(1);}'
    ].join('\n'),
    setup:[
      'Object.defineProperty(Object.prototype,"title",{',
      '  configurable:true,',
      '  set(value){globalThis.observedSource=String(value);}',
      '});'
    ].join('\n'),
    shouldRename:true,
    sourceObserved:false
  }
];

/**
 * Import the module before installing hostile prototype setters, then invoke
 * its exported writer. This keeps the mutation between module initialization
 * and the precise record write under test.
 * @param {string} code
 * @param {string} setup
 * @returns {{answer:number,source:string|null}}
 */
function execute(code,setup){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'obfs-agent4-record-proof-'));
  try{
    fs.writeFileSync(path.join(dir,'case.mjs'),code);
    fs.writeFileSync(path.join(dir,'runner.mjs'),[
      'const loaded=await import("./case.mjs");',
      setup,
      'const answer=loaded.run();',
      'process.stdout.write(JSON.stringify({answer,source:globalThis.observedSource??null})+"\\n");'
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

for(const item of variants){
  test('inert-record setter boundary: '+item.name,()=>{
    const baseline=execute(item.source,item.setup);
    assert.equal(baseline.answer,17);
    assert.equal(typeof baseline.source==='string',item.sourceObserved);
    if(item.sourceObserved)assert.match(baseline.source??'',/payload\.answer/u);
    const evidence=[];
    for(const mode of MODES){
      const output=obfuscateFiles([{
        path:'case.mjs',sourceType:'module',code:item.source
      }],{
        mode,seed:'agent4-record-setter-'+item.name+'-'+mode,
        closedWorld:true,identifiers:false,properties:true,strings:false
      }).files[0];
      const emitted=execute(String(output.code),item.setup);
      assert.deepEqual(emitted,baseline,mode+' native/emitted');
      if(item.shouldRename){
        assert.equal(output.metrics.properties,2,
          'only the private payload owner fields should be renamed');
      }else{
        assert.equal(output.metrics.properties,0,
          'a mutable or accessor-backed record must not admit function source changes');
      }
      evidence.push({mode,properties:output.metrics.properties});
    }
    console.log('AGENT4_INERT_RECORD_SETTER_BOUNDARY '+
      JSON.stringify({name:item.name,baseline,evidence}));
  });
}
