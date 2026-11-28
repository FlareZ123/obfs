'use strict';

const {pairedBudgetBound}=require('./paired-budget-bound');

const EXPECTED_NODE_VERSION='v22.23.4';

/** @typedef {'linux'|'win32'} BudgetPlatform */
/** @typedef {'sco-batch'|'sno-resident'} BudgetKind */
/** @typedef {{name:string,kind:BudgetKind,platform:BudgetPlatform,variant:string}} BudgetArtifact */

/** @type {ReadonlyArray<BudgetArtifact>} */
const REQUIRED_BUDGET_ARTIFACTS=Object.freeze([
  {name:'sco-batch-Linux/sco-batch-Linux.json',kind:'sco-batch',platform:'linux',variant:'resident'},
  {name:'sco-batch-Linux/sco-batch-stability-Linux.json',kind:'sco-batch',platform:'linux',variant:'stability'},
  {name:'sco-batch-Linux/sco-batch-fresh-client-Linux.json',kind:'sco-batch',platform:'linux',variant:'fresh-client'},
  {name:'sco-batch-Windows/sco-batch-Windows.json',kind:'sco-batch',platform:'win32',variant:'resident'},
  {name:'sco-batch-Windows/sco-batch-stability-Windows.json',kind:'sco-batch',platform:'win32',variant:'stability'},
  {name:'sco-batch-Windows/sco-batch-fresh-client-Windows.json',kind:'sco-batch',platform:'win32',variant:'fresh-client'},
  {name:'sno-resident-Linux/sno-resident-Linux.json',kind:'sno-resident',platform:'linux',variant:'resident'},
  {name:'sno-resident-Linux/sno-resident-compact-Linux.json',kind:'sno-resident',platform:'linux',variant:'compact'},
  {name:'sno-resident-Windows/sno-resident-Windows.json',kind:'sno-resident',platform:'win32',variant:'resident'},
  {name:'sno-resident-Windows/sno-resident-compact-Windows.json',kind:'sno-resident',platform:'win32',variant:'compact'}
]);

/** @param {unknown} value @returns {value is Record<string,unknown>} */
function isRecord(value){
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} length
 * @param {boolean} allowZero
 * @returns {number[]|null}
 */
function numberArray(value,length,allowZero){
  if(!Array.isArray(value)||value.length!==length)return null;
  const result=[];
  for(const item of value){
    if(typeof item!=='number'||!Number.isFinite(item)||
       (allowZero?item<0:item<=0))return null;
    result.push(item);
  }
  return result;
}

/**
 * Compare the stored statistical summary with a recomputation over the raw
 * samples. The samples, not a producer's summary labels, are authoritative.
 *
 * @param {unknown} value
 * @param {ReturnType<typeof pairedBudgetBound>} expected
 * @param {string} prefix
 * @param {string[]} unresolved
 * @param {string[]} blockers
 */
function compareBound(value,expected,prefix,unresolved,blockers){
  if(!isRecord(value)){
    unresolved.push(prefix+' is missing its paired-budget summary');
    return;
  }
  const expectedRecord=/** @type {Record<string,unknown>} */ (expected);
  for(const key of [
    'samplePairs','threshold','confidenceRequested','confidenceAttained',
    'ratioOfMedians','medianOfPairedRatios','lowerMedianBound',
    'upperMedianBound','decision','observedPairsWithinBudget'
  ]){
    const wanted=expectedRecord[key];
    const actual=value[key];
    if(typeof wanted==='number'){
      if(typeof actual!=='number'||!Number.isFinite(actual)||
         Math.abs(actual-wanted)>1e-10*Math.max(1,Math.abs(wanted))){
        blockers.push(prefix+' summary field '+key+' contradicts its raw samples');
      }
    }else if(actual!==wanted){
      blockers.push(prefix+' summary field '+key+' contradicts its raw samples');
    }
  }
}

/**
 * Validate a source-pinned SCO batch report against the exact experiment
 * matrix. A single observed CPU pair above 2.5x is a blocker even if the
 * sample median bound is otherwise supported.
 *
 * @param {Record<string,unknown>} document
 * @param {BudgetArtifact} artifact
 * @param {string} expectedSha
 * @param {string[]} blockers
 * @param {string[]} unresolved
 */
function validateScoBatch(document,artifact,expectedSha,blockers,unresolved){
  const prefix='Budget artifact '+artifact.name;
  if(document.source!=='sims/sco-batch-resident-cpu.js'){
    unresolved.push(prefix+' has an unexpected producer');
  }
  if(document.sourceCommit!==expectedSha){
    blockers.push(prefix+' is not pinned to the dispatched candidate SHA');
  }
  if(document.node!==EXPECTED_NODE_VERSION){
    unresolved.push(prefix+' does not use pinned Node '+EXPECTED_NODE_VERSION);
  }
  if(document.platform!==artifact.platform){
    blockers.push(prefix+' claims the wrong platform');
  }

  const stability=artifact.variant==='stability';
  const fresh=artifact.variant==='fresh-client';
  const rounds=stability?51:13;
  const calls=stability?24576:12288;
  const iterations=stability?[1000]:[1,1000];
  if(document.batchSize!==1024||document.perObservationCalls!==calls){
    unresolved.push(prefix+' does not match the frozen batch-size/call-count contract');
  }
  if(document.initializationExcluded!==!fresh||
     document.serverInitializationExcluded!==true||
     document.clientInitializationIncluded!==fresh||
     document.stability!==stability){
    unresolved.push(prefix+' has an incorrect initialization or stability boundary');
  }
  if(typeof document.cpuScope!=='string'||document.cpuScope.length===0){
    unresolved.push(prefix+' is missing its measured CPU boundary');
  }
  if(!Array.isArray(document.rows)||document.rows.length!==iterations.length){
    unresolved.push(prefix+' has the wrong workload-row count');
    return;
  }

  for(let index=0;index<iterations.length;index++){
    const rawRow=document.rows[index];
    const rowPrefix=prefix+' row '+index;
    if(!isRecord(rawRow)){
      unresolved.push(rowPrefix+' is not an object');
      continue;
    }
    const row=rawRow;
    if(row.iterationsPerCall!==iterations[index]||
       row.batchSize!==1024||row.totalCalls!==calls){
      unresolved.push(rowPrefix+' does not match the frozen workload identity');
    }
    const cpu=isRecord(row.rawCpuMs)?row.rawCpuMs:null;
    const wall=isRecord(row.rawWallMs)?row.rawWallMs:null;
    if(!cpu||!wall){
      unresolved.push(rowPrefix+' is missing raw CPU or wall-time samples');
      continue;
    }
    const nativeCpu=numberArray(cpu.native,rounds,true);
    const candidateCpu=numberArray(cpu.batched,rounds,true);
    const nativeWall=numberArray(wall.native,rounds,false);
    const candidateWall=numberArray(wall.batched,rounds,false);
    if(!nativeCpu||!candidateCpu||!nativeWall||!candidateWall){
      unresolved.push(rowPrefix+' has malformed raw sample arrays');
      continue;
    }

    const unresolvedCpu=nativeCpu.filter((value,i)=>
      value===0||candidateCpu[i]===0).length;
    const strictCpu=nativeCpu.filter((value,i)=>
      value>0&&candidateCpu[i]>2.5*value).length;
    const strictWall=nativeWall.filter((value,i)=>
      candidateWall[i]>2.5*value).length;
    if(row.unresolvedCpuPairs!==unresolvedCpu||
       row.strictCpuOverBudgetPairs!==strictCpu||
       row.strictWallOverBudgetPairs!==strictWall){
      blockers.push(rowPrefix+' summary counts contradict its raw samples');
    }
    if(strictCpu>0){
      blockers.push(rowPrefix+' contains '+strictCpu+' observed SCO CPU pair(s) above 2.5x');
    }
    if(unresolvedCpu>0){
      unresolved.push(rowPrefix+' contains '+unresolvedCpu+' unresolved zero-CPU pair(s)');
      if(row.cpuBound!==null){
        blockers.push(rowPrefix+' reports a CPU bound despite unresolved zero-CPU pairs');
      }
    }else{
      const cpuBound=pairedBudgetBound(nativeCpu,candidateCpu);
      compareBound(row.cpuBound,cpuBound,rowPrefix+' CPU',unresolved,blockers);
      if(cpuBound.decision==='exceeded'){
        blockers.push(rowPrefix+' paired CPU median bound exceeds 2.5x');
      }else if(cpuBound.decision!=='supported'){
        unresolved.push(rowPrefix+' paired CPU median bound is inconclusive');
      }
    }
    const wallBound=pairedBudgetBound(nativeWall,candidateWall);
    compareBound(row.wallBound,wallBound,rowPrefix+' wall',unresolved,blockers);
  }
}

/**
 * Validate one SNO resident profile, including its direct selected-leaf
 * stress rows. Initialization is excluded symmetrically for both variants.
 *
 * @param {Record<string,unknown>} document
 * @param {BudgetArtifact} artifact
 * @param {string} expectedSha
 * @param {string[]} blockers
 * @param {string[]} unresolved
 */
function validateSnoResident(document,artifact,expectedSha,blockers,unresolved){
  const prefix='Budget artifact '+artifact.name;
  const compact=artifact.variant==='compact';
  if(document.source!=='sims/sno-resident-budget.js'){
    unresolved.push(prefix+' has an unexpected producer');
  }
  if(document.sourceCommit!==expectedSha){
    blockers.push(prefix+' is not pinned to the dispatched candidate SHA');
  }
  if(document.node!==EXPECTED_NODE_VERSION){
    unresolved.push(prefix+' does not use pinned Node '+EXPECTED_NODE_VERSION);
  }
  if(document.platform!==artifact.platform){
    blockers.push(prefix+' claims the wrong platform');
  }
  if(document.compact!==compact||document.initializationExcluded!==true){
    unresolved.push(prefix+' has an incorrect compact or post-initialization boundary');
  }

  /** @type {Array<[number,number]>} */
  const appWorkloads=[[1,50000],[50,2500],[1000,80],[10000,5]];
  /** @type {Array<[number,number]>} */
  const leafWorkloads=compact?[[0,200000000],[0,400000000]]:
    [[0,40000000],[0,80000000]];
  let totalStrictCpu=0;
  let totalStrictWall=0;
  let allCpuSupported=true;

  /**
   * @param {unknown} values
   * @param {Array<[number,number]>} workloads
   * @param {string} label
   */
  const validateRows=(values,workloads,label)=>{
    if(!Array.isArray(values)||values.length!==workloads.length){
      unresolved.push(prefix+' has the wrong '+label+' row count');
      allCpuSupported=false;
      return;
    }
    for(let index=0;index<workloads.length;index++){
      const rowPrefix=prefix+' '+label+' row '+index;
      const rawRow=values[index];
      if(!isRecord(rawRow)){
        unresolved.push(rowPrefix+' is not an object');
        allCpuSupported=false;
        continue;
      }
      const row=rawRow;
      if(row.events!==workloads[index][0]||
         row.repetitions!==workloads[index][1]||
         row.allOutputsEquivalent!==true){
        unresolved.push(rowPrefix+' does not match the frozen workload or output-parity contract');
      }
      const nativeCpu=numberArray(row.nativeCpuMs,13,false);
      const snoCpu=numberArray(row.snoCpuMs,13,false);
      const nativeWall=numberArray(row.nativeMs,13,false);
      const snoWall=numberArray(row.snoMs,13,false);
      if(!nativeCpu||!snoCpu||!nativeWall||!snoWall){
        unresolved.push(rowPrefix+' has malformed raw CPU or wall-time samples');
        allCpuSupported=false;
        continue;
      }
      const strictCpu=nativeCpu.filter((value,i)=>snoCpu[i]>2.5*value).length;
      const strictWall=nativeWall.filter((value,i)=>snoWall[i]>2.5*value).length;
      totalStrictCpu+=strictCpu;
      totalStrictWall+=strictWall;
      if(row.strictCpuOverBudgetPairs!==strictCpu||
         row.strictOverBudgetPairs!==strictWall){
        blockers.push(rowPrefix+' summary counts contradict its raw samples');
      }
      if(strictCpu>0){
        blockers.push(rowPrefix+' contains '+strictCpu+' observed SNO CPU pair(s) above 2.5x');
      }
      const cpuBound=pairedBudgetBound(nativeCpu,snoCpu);
      compareBound(row.cpuBudget,cpuBound,rowPrefix+' CPU',unresolved,blockers);
      const wallBound=pairedBudgetBound(nativeWall,snoWall);
      compareBound(row.budget,wallBound,rowPrefix+' wall',unresolved,blockers);
      if(cpuBound.decision==='exceeded'){
        blockers.push(rowPrefix+' paired CPU median bound exceeds 2.5x');
        allCpuSupported=false;
      }else if(cpuBound.decision!=='supported'){
        unresolved.push(rowPrefix+' paired CPU median bound is inconclusive');
        allCpuSupported=false;
      }
    }
  };

  validateRows(document.rows,appWorkloads,'application');
  validateRows(document.leafRows,leafWorkloads,'selected-leaf');
  if(document.strictCpuBreaches!==totalStrictCpu||
     document.strictWallBreaches!==totalStrictWall){
    blockers.push(prefix+' aggregate strict-overbudget counts contradict its raw samples');
  }
  if(totalStrictCpu>0&&document.cpuSampleVerdict!=='sample-breached'){
    blockers.push(prefix+' hides an observed CPU budget breach in its verdict');
  }else if(totalStrictCpu===0&&document.cpuSampleVerdict!=='sample-unbreached'){
    unresolved.push(prefix+' does not report the raw CPU sample verdict');
  }
  if(document.medianCpuPopulationsSupported!==allCpuSupported){
    blockers.push(prefix+' median-support summary contradicts its raw CPU populations');
  }
}

/**
 * Validate the complete set of source-pinned SCO/SNO raw performance receipts.
 * Missing, malformed or wrong-runtime evidence is inconclusive; source mismatch
 * and observed 2.5x CPU breaches are explicit blockers.
 *
 * @param {unknown} recordsValue
 * @param {string} expectedSha
 * @returns {{blockers:string[],unresolved:string[],artifactHashes:Array<{name:string,sha256:string,platform:string}>}}
 */
function validateBudgetEvidence(recordsValue,expectedSha){
  /** @type {string[]} */
  const blockers=[];
  /** @type {string[]} */
  const unresolved=[];
  /** @type {Array<{name:string,sha256:string,platform:string}>} */
  const artifactHashes=[];
  if(!Array.isArray(recordsValue)){
    unresolved.push('Raw performance artifact collection is not an array');
  }
  const records=Array.isArray(recordsValue)?recordsValue:[];
  if(records.length!==REQUIRED_BUDGET_ARTIFACTS.length){
    unresolved.push('Expected '+REQUIRED_BUDGET_ARTIFACTS.length+
      ' raw SCO/SNO performance artifacts; found '+records.length);
  }
  const byName=new Map();
  for(let index=0;index<records.length;index++){
    const raw=records[index];
    if(!isRecord(raw)||typeof raw.name!=='string'||
       typeof raw.sha256!=='string'||!Object.hasOwn(raw,'document')){
      unresolved.push('Raw performance artifact record '+index+' is malformed');
      continue;
    }
    if(!/^[0-9a-f]{64}$/u.test(raw.sha256)){
      unresolved.push('Raw performance artifact '+raw.name+' has a malformed SHA-256');
    }
    if(byName.has(raw.name)){
      blockers.push('Duplicate raw performance artifact '+raw.name);
    }
    byName.set(raw.name,raw);
    const required=REQUIRED_BUDGET_ARTIFACTS.find(item=>item.name===raw.name);
    if(!required){
      unresolved.push('Unexpected raw performance artifact '+raw.name);
    }
    artifactHashes.push({
      name:raw.name,sha256:raw.sha256,
      platform:required?required.platform:'unknown'
    });
  }

  for(const artifact of REQUIRED_BUDGET_ARTIFACTS){
    const record=byName.get(artifact.name);
    if(!record){
      unresolved.push('Missing required raw performance artifact '+artifact.name);
      continue;
    }
    if(!isRecord(record.document)){
      unresolved.push('Raw performance artifact '+artifact.name+' is not a JSON object');
      continue;
    }
    if(artifact.kind==='sco-batch'){
      validateScoBatch(record.document,artifact,expectedSha,blockers,unresolved);
    }else{
      validateSnoResident(record.document,artifact,expectedSha,blockers,unresolved);
    }
  }
  return {blockers,unresolved,artifactHashes};
}

module.exports={
  EXPECTED_NODE_VERSION,REQUIRED_BUDGET_ARTIFACTS,validateBudgetEvidence
};
