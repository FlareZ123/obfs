'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const {obfuscateFiles}=require('../src');
const {atomicWrite}=require('../src/atomic');

/** @typedef {{path:string,code:string,sourceType:'module'}} ModuleFile */

/**
 * The only runtime delta under test is a statically proven rename of two
 * captured payload fields and ordinary local identifiers. The local
 * `document` record is intentionally inert and never read.
 */
const source=[
  'const document={title:"ready"};',
  'const payload={answer:7,addend:9};',
  'function protectedFn(secretArg){return secretArg+payload.answer+payload.addend;}',
  'document.title=protectedFn;',
  'export function sample(rounds){',
  '  let checksum=0;',
  '  for(let index=0;index<rounds;index++)checksum+=protectedFn(index&1023);',
  '  return checksum;',
  '}',
  'console.log(sample(Number(process.argv[2])));'
].join('\n');

/**
 * Measure a complete native or emitted ESM process, including module startup.
 * @param {string} directory
 * @param {number} rounds
 * @returns {{ms:number,output:string}}
 */
function run(directory,rounds) {
  const before=performance.now();
  const child=spawnSync(process.execPath,[path.join(directory,'entry.mjs'),String(rounds)],{
    encoding:'utf8',timeout:30000,maxBuffer:1024*1024
  });
  const ms=performance.now()-before;
  if(child.error)throw child.error;
  assert.equal(child.status,0,child.stderr);
  return {ms,output:child.stdout};
}

/** @param {number[]} samples @returns {number} */
function median(samples) {
  const sorted=[...samples].sort((left,right)=>left-right);
  return sorted[Math.floor(sorted.length/2)];
}

/**
 * @typedef {{
 *   mode:'coo'|'sno',rounds:number,samples:number,nativeMs:number,
 *   emittedMs:number,ratio:number,within2point5:boolean,
 *   equalOutput:boolean,renamedProperties:number
 * }} BudgetRow
 */

/** @returns {Promise<{rows:BudgetRow[]}>} */
async function main() {
  /** @type {Array<'coo'|'sno'>} */
  const modes=['coo','sno'];
  /** @type {number[]} */
  const workloads=[1,100_000,1_000_000];
  /** @type {ModuleFile[]} */
  const input=[{path:'entry.mjs',sourceType:'module',code:source}];
  /** @type {BudgetRow[]} */
  const rows=[];

  for(const mode of modes) {
    const transformed=obfuscateFiles(input,{
      mode,closedWorld:true,seed:'agent4-local-document-record-budget-20261129/'+mode,
      identifiers:true,properties:true,strings:false
    });
    assert.equal(transformed.metrics.properties,2,
      mode+' must rename both captured payload properties');
    const nativeDir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-local-document-native-'));
    const emittedDir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-local-document-emitted-'));
    try {
      await atomicWrite(path.join(nativeDir,'entry.mjs'),source);
      await atomicWrite(path.join(emittedDir,'entry.mjs'),transformed.files[0].code);
      for(const rounds of workloads) {
        const expected=run(nativeDir,rounds).output;
        /** @type {number[]} */
        const nativeTimes=[];
        /** @type {number[]} */
        const emittedTimes=[];
        for(let sample=0;sample<9;sample++) {
          const order=sample%2===0?['native','emitted']:['emitted','native'];
          for(const variant of order) {
            const measured=run(variant==='native'?nativeDir:emittedDir,rounds);
            assert.equal(measured.output,expected,
              mode+' native/emitted output parity at '+rounds+' iterations');
            if(variant==='native')nativeTimes.push(measured.ms);
            else emittedTimes.push(measured.ms);
          }
        }
        const nativeMs=median(nativeTimes);
        const emittedMs=median(emittedTimes);
        const ratio=emittedMs/nativeMs;
        assert.ok(Number.isFinite(ratio)&&ratio>0);
        const within2point5=ratio<=2.5;
        rows.push({mode,rounds,samples:9,nativeMs,emittedMs,ratio,
          within2point5,equalOutput:true,renamedProperties:transformed.metrics.properties});
        assert.ok(within2point5,
          mode+' local-Document captured-payload process exceeded 2.5x at '+rounds+' iterations: '+ratio);
      }
    } finally {
      await Promise.all([nativeDir,emittedDir].map(directory=>
        fs.rm(directory,{recursive:true,force:true})));
    }
  }
  process.stdout.write('AGENT4_LOCAL_DOCUMENT_RECORD_BUDGET '+JSON.stringify({
    node:process.version,platform:process.platform,rows,
    scope:'Paired fresh Node ESM processes, one-event startup and repeated captured-payload calls; COO and SNO'
  })+'\n');
  return {rows};
}

if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={main};
