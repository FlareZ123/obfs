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

const source=[
  'const payload={answer:7,addend:9};',
  'function hidden(input){return input+payload.answer+payload.addend;}',
  'const record={__proto__:null};',
  'record.title=hidden;',
  'export function sample(){return hidden(1);}'
].join('\n');

/**
 * @param {string} code
 * @returns {{answer:number}}
 */
function execute(code){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'obfs-agent4-record-baseline-'));
  try{
    fs.writeFileSync(path.join(dir,'case.mjs'),code);
    fs.writeFileSync(path.join(dir,'runner.mjs'),[
      'const loaded=await import("./case.mjs");',
      'process.stdout.write(JSON.stringify({answer:loaded.sample()})+"\\n");'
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

test('current-main baseline refuses inert-record function storage in all modes',()=>{
  const baseline=execute(source);
  assert.deepEqual(baseline,{answer:17});
  /** @type {Parameters<typeof obfuscateFiles>[0]} */
  const files=[{path:'case.mjs',sourceType:'module',code:source}];
  for(const mode of MODES){
    const output=obfuscateFiles(files,{
      mode,seed:'agent4-inert-record-baseline-'+mode,
      closedWorld:true,identifiers:false,properties:true,strings:false
    }).files[0];
    assert.deepEqual(execute(String(output.code)),baseline,mode+' baseline parity');
    assert.equal(output.metrics.properties,0,
      'without the inert-record storage proof, hidden is not a private function value');
  }
});
