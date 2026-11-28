'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {test}=require('node:test');
const {pairedBudgetBound}=require('../sims/paired-budget-bound');
const {REQUIRED_BUDGET_ARTIFACTS}=require('../sims/acceptance-budget-evidence');
const {
  evaluateAcceptance,REQUIRED_JOBS,REQUIRED_DIMENSIONS
}=require('../sims/acceptance-decision');

const candidateSha='a'.repeat(40);

/**
 * @param {string} platform
 * @returns {string}
 */
function artifactFileName(platform){
  return platform==='linux'?'release-evidence-Linux.json':
    'release-evidence-Windows.json';
}

/** @returns {Record<string,string>} */
function successfulJobs(){
  return Object.fromEntries(REQUIRED_JOBS.map(name=>[name,'success']));
}

/**
 * @param {Array<Record<string,any>>} documents
 * @returns {Array<{name:string,sha256:string,platform:string}>}
 */
function artifactHashesFor(documents){
  return documents.map((document,index)=>({
    name:artifactFileName(document.platform),
    sha256:String(index+1).repeat(64),
    platform:document.platform
  }));
}

/**
 * Synthetic schema-only positive control. The current four-way experiment
 * reports auditStatus=not-integrated and cannot produce this external receipt.
 * @returns {Array<{name:string,sha256:string,document:Record<string,any>}>}
 */
function passingAttackerEvidence(){
  /**
   * @param {string} name
   * @param {Record<string,any>} document
   * @param {number} index
   * @returns {{name:string,sha256:string,document:Record<string,any>}}
   */
  const record=(name,document,index)=>({
    name,sha256:String(index+3).repeat(64),document
  });
  /** @param {'linux'|'win32'} platform */
  const jsimplifier=(platform)=>({
    toolCommit:'eaa72ae63758957ac95b2f5e3391fefb96827987',
    candidateSourceCommit:candidateSha,
    node:'v22.23.4',platform,
    sourceImportOriginalSha256:'a'.repeat(64),
    sourceImportPatchedSha256:'b'.repeat(64),
    dependencyPreparation:{removedUnusedGeminiJs:true,sourceImportPatched:true},
    results:{
      minified:{best:{cloneSucceeded:true}},
      published:{best:{cloneSucceeded:false}}
    }
  });
  /** @param {'linux'|'win32'} platform @returns {Record<string,any>} */
  const sco=(platform)=>({
    sourceCommit:candidateSha,platform,node:'v22.23.4',
    heldoutOutputsMatched:true,
    oneObservedWireBatchPerVariant:true,
    generated:{cloned:32},
    ordinaryMinified:{cloned:32},
    chromium:null
  });
  return [
    record('jsimplifier-Linux/jsimplifier-Linux.json',jsimplifier('linux'),0),
    record('jsimplifier-Windows/jsimplifier-Windows.json',jsimplifier('win32'),1),
    record('four-way-cross-runtime-Linux/four-way-cross-runtime-Linux.json',{
      sourceCommit:candidateSha,node:'v22.23.4',platform:'linux',
      sourceHashesMatch:true,
      staticAttackerVerdict:'resisted',
      candidateAttackAdvantage:'supported',
      candidateAuditStatus:'externally-audited',
      candidateChoice:'accept',
      strictComputeBudget:'sample-supported'
    },2),
    record('sco-equal-trust-Linux/sco-equal-trust-Linux.json',sco('linux'),3),
    record('sco-equal-trust-Windows/sco-equal-trust-Windows.json',sco('win32'),4),
    record('sco-equal-trust-browser-Linux/sco-equal-trust-browser-Linux.json',{
      ...sco('linux'),
      chromium:{executed:true,heldoutCount:32,cookieHttpOnly:true}
    },5)
  ];
}


/**
 * Synthetic raw performance receipts. Every record is tied to the candidate
 * SHA, exact Node runtime, frozen workload dimensions and raw paired samples.
 * @returns {Array<{name:string,sha256:string,document:Record<string,any>}>}
 */
function passingBudgetEvidence(){
  /** @param {number} count @param {number} multiplier @param {number} base */
  const pair=(count,multiplier,base)=>{
    const native=Array.from({length:count},(_,i)=>base+i);
    const protectedValues=native.map(value=>value*multiplier);
    return {native,protectedValues,bound:pairedBudgetBound(native,protectedValues)};
  };
  /** @param {string} platform @param {'resident'|'stability'|'fresh-client'} variant */
  const scoReport=(platform,variant)=>{
    const stability=variant==='stability';
    const fresh=variant==='fresh-client';
    const rounds=stability?51:13;
    const calls=stability?24576:12288;
    const iterations=stability?[1000]:[1,1000];
    const rows=iterations.map(iterationsPerCall=>{
      const cpu=pair(rounds,1.1,10);
      const wall=pair(rounds,1.2,20);
      return {
        iterationsPerCall,batchSize:1024,totalCalls:calls,
        rawCpuMs:{native:cpu.native,batched:cpu.protectedValues},
        rawWallMs:{native:wall.native,batched:wall.protectedValues},
        cpuBound:cpu.bound,wallBound:wall.bound,
        strictCpuOverBudgetPairs:0,unresolvedCpuPairs:0,
        strictWallOverBudgetPairs:0
      };
    });
    return {
      source:'sims/sco-batch-resident-cpu.js',sourceCommit:candidateSha,
      platform,node:'v22.23.4',batchSize:1024,perObservationCalls:calls,
      initializationExcluded:!fresh,serverInitializationExcluded:true,
      clientInitializationIncluded:fresh,stability,
      cpuScope:'Synthetic paired CPU evidence for schema controls',rows
    };
  };
  /** @param {number} events @param {number} repetitions */
  const snoRow=(events,repetitions)=>{
    const cpu=pair(13,1.1,10);
    const wall=pair(13,1.2,20);
    return {
      events,repetitions,nativeMs:wall.native,snoMs:wall.protectedValues,
      nativeCpuMs:cpu.native,snoCpuMs:cpu.protectedValues,
      budget:wall.bound,cpuBudget:cpu.bound,
      strictOverBudgetPairs:0,strictCpuOverBudgetPairs:0,
      allOutputsEquivalent:true
    };
  };
  /** @param {'linux'|'win32'} platform @param {boolean} compact */
  const snoReport=(platform,compact)=>{
    const leaf=compact?[[0,200000000],[0,400000000]]:
      [[0,40000000],[0,80000000]];
    return {
      source:'sims/sno-resident-budget.js',sourceCommit:candidateSha,
      node:'v22.23.4',platform,compact,initializationExcluded:true,
      rows:[[1,50000],[50,2500],[1000,80],[10000,5]].map(([events,repetitions])=>
        snoRow(events,repetitions)),
      leafRows:leaf.map(([events,repetitions])=>snoRow(events,repetitions)),
      strictCpuBreaches:0,strictWallBreaches:0,
      cpuSampleVerdict:'sample-unbreached',medianCpuPopulationsSupported:true
    };
  };
  return REQUIRED_BUDGET_ARTIFACTS.map((artifact,index)=>({
    name:artifact.name,sha256:String(index+1).padStart(64,'0'),
    document:artifact.kind==='sco-batch'?
      scoReport(artifact.platform,/** @type {'resident'|'stability'|'fresh-client'} */(artifact.variant)):
      snoReport(artifact.platform,artifact.variant==='compact')
  }));
}

/**
 * @param {Array<Record<string,any>>} documents
 * @param {Record<string,string>} [jobs]
 * @param {Array<{name:string,sha256:string,document:Record<string,any>}>} [attackerEvidence]
 * @param {Array<{name:string,sha256:string,document:Record<string,any>}>} [budgetEvidence]
 */
function decide(documents,jobs=successfulJobs(),attackerEvidence=passingAttackerEvidence(),budgetEvidence=passingBudgetEvidence()){
  return evaluateAcceptance(
    jobs,documents,candidateSha,artifactHashesFor(documents),attackerEvidence,budgetEvidence
  );
}

/**
 * Execute the actual CLI in an isolated working directory.
 * @param {Array<Record<string,any>>} documents
 * @param {{malformed?:boolean,missingDirectory?:boolean,missingBudgetDirectory?:boolean,jobs?:Record<string,string>,attackerEvidence?:Array<{name:string,sha256:string,document:Record<string,any>}>,budgetEvidence?:Array<{name:string,sha256:string,document:Record<string,any>}>}} [options]
 * @returns {Promise<{status:number|null,stdout:string,stderr:string,decision:any}>}
 */
async function runCli(documents,options={}){
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-acceptance-'));
  const evidenceDirectory=path.join(directory,'release-evidence');
  const attackerDirectory=path.join(directory,'attacker-evidence');
  const budgetDirectory=path.join(directory,'budget-evidence');
  const attackerEvidence=options.attackerEvidence??passingAttackerEvidence();
  const budgetEvidence=options.budgetEvidence??passingBudgetEvidence();
  const decisionPath=path.join(directory,'acceptance-decision.json');
  if(!options.missingDirectory){
    await fs.mkdir(evidenceDirectory);
    for(const document of documents){
      await fs.writeFile(
        path.join(evidenceDirectory,artifactFileName(document.platform)),
        JSON.stringify(document)
      );
    }
  }
  if(options.malformed&&!options.missingDirectory){
    await fs.writeFile(
      path.join(evidenceDirectory,'release-evidence-malformed.json'),
      '{ malformed'
    );
  }
  for(const record of attackerEvidence){
    const file=path.join(attackerDirectory,...record.name.split('/'));
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,JSON.stringify(record.document));
  }
  if(!options.missingBudgetDirectory){
    await fs.mkdir(budgetDirectory,{recursive:true});
    for(const record of budgetEvidence){
      const file=path.join(budgetDirectory,...record.name.split('/'));
      await fs.mkdir(path.dirname(file),{recursive:true});
      await fs.writeFile(file,JSON.stringify(record.document));
    }
  }
  const scriptPath=path.resolve(__dirname,'../sims/acceptance-decision.js');
  const result=spawnSync(process.execPath,[scriptPath],{
    cwd:directory,
    encoding:'utf8',
    env:{
      ...process.env,
      OBFS_ACCEPTANCE_EXPECTED_SHA:candidateSha,
      OBFS_ACCEPTANCE_EVIDENCE_DIR:evidenceDirectory,
      OBFS_ACCEPTANCE_ATTACKER_EVIDENCE_DIR:attackerDirectory,
      OBFS_ACCEPTANCE_BUDGET_EVIDENCE_DIR:budgetDirectory,
      OBFS_ACCEPTANCE_DECISION_FILE:decisionPath,
      OBFS_ACCEPTANCE_JOB_RESULTS:JSON.stringify(options.jobs||successfulJobs())
    }
  });
  let decision=null;
  try{
    decision=JSON.parse(await fs.readFile(decisionPath,'utf8'));
  }catch{
    // Malformed artifacts fail before a decision document can be written.
  }
  await fs.rm(directory,{recursive:true,force:true});
  return {
    status:result.status,
    stdout:result.stdout||'',
    stderr:result.stderr||'',
    decision
  };
}

/**
 * @param {string} platform
 * @returns {Record<string,any>}
 */
function passingDocument(platform){
  const dimensions=Object.fromEntries(REQUIRED_DIMENSIONS.map(name=>[name,'passed']));
  const budget=()=>({
    verdict:'sample-supported',
    strictObservedVerdict:'no-observed-exceedances',
    observedOverBudgetPairs:0,
    observedSampleHasOverBudgetPair:false
  });
  return {
    source:'sims/release-evidence-gate.js',
    sourceCommit:candidateSha,
    node:'v22.23.4',
    platform,
    summary:{
      verdict:'RELEASE-GO',
      attackedModes:['sco'],
      attackEvidence:{
        coo:{verdict:'resisted-within-budget'},
        sno:{verdict:'resisted-within-budget'},
        sco:{
          verdict:'demonstrated-functional-clone',
          sameAccountFunctionalReplay:true,
          privateSourceExtraction:'resisted-within-budget',
          unauthorizedTokenBypass:'resisted-within-budget'
        }
      },
      securityAxes:{
        staticReconstruction:{coo:'resisted',sno:'resisted',sco:'resisted'},
        dynamicInstrumentation:{coo:'resisted',sno:'resisted',sco:'resisted'},
        unauthorizedModification:{coo:'resisted',sno:'resisted',sco:'resisted'},
        environmentControl:{coo:'resisted',sno:'resisted',sco:'resisted'},
        authorizedServiceRelay:{coo:'not-applicable',sno:'not-applicable',sco:'legitimate-token-relay-reproduces-output'}
      },
      acceptance:{
        candidateSha,
        decision:'GO',
        dimensions
      },
      performance:{
        coo:{verdict:'sample-supported'},
        sno:{verdict:'sample-supported'},
        sco:{verdict:'sample-supported'},
        crossModeFamilywise:budget(),
        computeBoundaryFamilywise:budget(),
        snoPostInit:budget()
      }
    }
  };
}

test('GO requires exact-source evidence from both supported platforms',()=>{
  const decision=decide([
    passingDocument('linux'),passingDocument('win32')
  ]);
  assert.equal(decision.verdict,'RELEASE-GO');
  assert.deepEqual(decision.platforms,['linux','win32']);
  assert.deepEqual(decision.blockers,[]);
  assert.deepEqual(decision.unresolved,[]);
});

test('a green matched-minifier job cannot replace missing attacker artifacts',()=>{
  const decision=decide([
    passingDocument('linux'),passingDocument('win32')
  ],successfulJobs(),[]);
  assert.equal(decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.ok(decision.unresolved.some(value=>value.includes(
    'Missing required attacker evidence artifact four-way-cross-runtime-Linux')));
});

test('a matched-minifier rejection blocks a receipt that claims GO',()=>{
  const evidence=passingAttackerEvidence();
  const fourWay=evidence.find(item=>item.name.startsWith('four-way-cross-runtime'));
  assert.ok(fourWay);
  fourWay.document.candidateChoice='reject';
  fourWay.document.candidateAttackAdvantage='contradicted';
  fourWay.document.staticAttackerVerdict='reconstructed';
  const decision=decide([
    passingDocument('linux'),passingDocument('win32')
  ],successfulJobs(),evidence);
  assert.equal(decision.verdict,'RELEASE-BLOCKED');
  assert.ok(decision.blockers.some(value=>value.includes(
    'rejects the candidate against the matched minifier')));
});

test('a declared but unaudited four-way advantage cannot authorize GO',()=>{
  const evidence=passingAttackerEvidence();
  const fourWay=evidence.find(item=>item.name.startsWith('four-way-cross-runtime'));
  assert.ok(fourWay);
  fourWay.document.candidateChoice='inconclusive';
  fourWay.document.candidateAttackAdvantage='inconclusive';
  fourWay.document.candidateAuditStatus='not-integrated';
  fourWay.document.staticAttackerVerdict='inconclusive';
  const decision=decide([
    passingDocument('linux'),passingDocument('win32')
  ],successfulJobs(),evidence);
  assert.equal(decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.ok(decision.unresolved.some(value=>value.includes(
    'no trusted external attacker-cost audit')));
});

test('a published-code JSIMPLIFIER clone blocks GO',()=>{
  const evidence=passingAttackerEvidence();
  const js=evidence.find(item=>item.name.startsWith('jsimplifier-Linux'));
  assert.ok(js);
  js.document.results.published.best.cloneSucceeded=true;
  const decision=decide([
    passingDocument('linux'),passingDocument('win32')
  ],successfulJobs(),evidence);
  assert.equal(decision.verdict,'RELEASE-BLOCKED');
  assert.ok(decision.blockers.some(value=>value.includes(
    'successfully reconstructs the published obfuscated graph')));
});

test('the CLI exits successfully only for the all-requirements-passing positive fixture',async()=>{
  const result=await runCli([
    passingDocument('linux'),passingDocument('win32')
  ]);
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.decision.verdict,'RELEASE-GO');
  /** @type {Array<{name:string,sha256:string,platform:string}>} */
  const hashes=result.decision.artifactHashes;
  assert.equal(hashes.length,2);
  assert.ok(hashes.every(item=>/^[0-9a-f]{64}$/u.test(item.sha256)));
  assert.equal(result.decision.budgetArtifactHashes.length,10);
});

test('the CLI rejects a failed workflow job even when both receipts say GO',async()=>{
  const jobs=successfulJobs();
  jobs['sco-cpu']='failure';
  const result=await runCli([
    passingDocument('linux'),passingDocument('win32')
  ],{jobs});
  assert.equal(result.status,1);
  assert.equal(result.decision.verdict,'RELEASE-BLOCKED');
});

test('the CLI rejects RELEASE-BLOCKED artifacts at process level',async()=>{
  const linux=passingDocument('linux');
  linux.summary.verdict='RELEASE-BLOCKED';
  const result=await runCli([linux,passingDocument('win32')]);
  assert.equal(result.status,1);
  assert.equal(result.decision.verdict,'RELEASE-BLOCKED');
});

test('the CLI rejects sample-exceeded compute evidence at process level',async()=>{
  const linux=passingDocument('linux');
  linux.summary.performance.computeBoundaryFamilywise.observedOverBudgetPairs=1;
  const result=await runCli([linux,passingDocument('win32')]);
  assert.equal(result.status,1);
  assert.equal(result.decision.verdict,'RELEASE-BLOCKED');
});

test('the CLI rejects sample-inconclusive evidence at process level',async()=>{
  const linux=passingDocument('linux');
  linux.summary.performance.coo.verdict='sample-inconclusive';
  const result=await runCli([linux,passingDocument('win32')]);
  assert.equal(result.status,1);
  assert.equal(result.decision.verdict,'RESEARCH-INCONCLUSIVE');
});

test('the CLI rejects static reconstruction at process level',async()=>{
  const linux=passingDocument('linux');
  linux.summary.securityAxes.staticReconstruction.coo='recovered-selected-functions';
  const result=await runCli([linux,passingDocument('win32')]);
  assert.equal(result.status,1);
  assert.equal(result.decision.verdict,'RELEASE-BLOCKED');
});

test('the CLI rejects an SNO claimed-protection loader substitution',async()=>{
  const linux=passingDocument('linux');
  linux.summary.securityAxes.unauthorizedModification.sno='owner-loader-substitution';
  const result=await runCli([linux,passingDocument('win32')]);
  assert.equal(result.status,1);
  assert.equal(result.decision.verdict,'RELEASE-BLOCKED');
});

test('the CLI rejects an SCO unauthorized token bypass',async()=>{
  const linux=passingDocument('linux');
  linux.summary.attackEvidence.sco.unauthorizedTokenBypass='demonstrated';
  const result=await runCli([linux,passingDocument('win32')]);
  assert.equal(result.status,1);
  assert.equal(result.decision.verdict,'RELEASE-BLOCKED');
});

test('the CLI refuses acceptance when positive protection yield is unmeasured',async()=>{
  const linux=passingDocument('linux');
  linux.summary.acceptance.dimensions.positiveYield='unmeasured';
  const result=await runCli([linux,passingDocument('win32')]);
  assert.equal(result.status,1);
  assert.equal(result.decision.verdict,'RESEARCH-INCONCLUSIVE');
});

test('the CLI rejects semantic parity failures',async()=>{
  const linux=passingDocument('linux');
  linux.summary.acceptance.dimensions.semanticParity='failed';
  const result=await runCli([linux,passingDocument('win32')]);
  assert.equal(result.status,1);
  assert.equal(result.decision.verdict,'RELEASE-BLOCKED');
});

test('the CLI rejects missing platform data at process level',async()=>{
  const result=await runCli([passingDocument('linux')]);
  assert.equal(result.status,1);
  assert.equal(result.decision.verdict,'RESEARCH-INCONCLUSIVE');
});

test('the CLI rejects malformed JSON while retaining its artifact hash and candidate SHA',async()=>{
  const result=await runCli([
    passingDocument('linux'),passingDocument('win32')
  ],{malformed:true});
  assert.equal(result.status,1);
  assert.equal(result.decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.equal(result.decision.candidateSha,candidateSha);
  /** @type {Array<{name:string,sha256:string,platform:string}>} */
  const hashes=result.decision.artifactHashes;
  assert.equal(hashes.length,3);
  assert.ok(hashes.some(item=>item.platform==='unknown'));
});

test('the CLI records a missing evidence directory and fails closed',async()=>{
  const result=await runCli([],{missingDirectory:true});
  assert.equal(result.status,1);
  assert.equal(result.decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.equal(result.decision.candidateSha,candidateSha);
  assert.deepEqual(result.decision.artifactHashes,[]);
});

test('green child jobs cannot override an explicit blocked evidence verdict',()=>{
  const linux=passingDocument('linux');
  linux.summary.verdict='RELEASE-BLOCKED';
  const decision=decide([
    linux,passingDocument('win32')
  ]);
  assert.equal(decision.verdict,'RELEASE-BLOCKED');
  assert.ok(decision.blockers.some(value=>value.includes('RELEASE-BLOCKED')));
});

test('a demonstrated functional clone vetoes GO even if a receipt claims success',()=>{
  const linux=passingDocument('linux');
  linux.summary.attackEvidence.coo.verdict='demonstrated-functional-clone';
  const decision=decide([
    linux,passingDocument('win32')
  ]);
  assert.equal(decision.verdict,'RELEASE-BLOCKED');
  assert.ok(decision.blockers.some(value=>value.includes('functional clone')));
});

test('missing or unmeasured acceptance dimensions remain inconclusive',()=>{
  const linux=passingDocument('linux');
  linux.summary.acceptance.dimensions.attackerAdvantage='unmeasured';
  const decision=decide([
    linux,passingDocument('win32')
  ]);
  assert.equal(decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.ok(decision.unresolved.some(value=>value.includes('attackerAdvantage')));
});

test('any strict over-budget observation vetoes a nominally supported median',()=>{
  const linux=passingDocument('linux');
  linux.summary.performance.computeBoundaryFamilywise.observedOverBudgetPairs=1;
  const decision=decide([
    linux,passingDocument('win32')
  ]);
  assert.equal(decision.verdict,'RELEASE-BLOCKED');
  assert.ok(decision.blockers.some(value=>value.includes('strict over-budget')));
});

test('stale evidence and incomplete job results cannot pass',()=>{
  const linux=passingDocument('linux');
  linux.sourceCommit='b'.repeat(40);
  const jobs=successfulJobs();
  jobs['sco-cpu']='failure';
  const decision=decide([linux,passingDocument('win32')],jobs);
  assert.equal(decision.verdict,'RELEASE-BLOCKED');
  assert.ok(decision.blockers.some(value=>value.includes('candidate SHA')));
  assert.ok(decision.blockers.some(value=>value.includes('sco-cpu')));
});

test('missing platform evidence cannot pass',()=>{
  const decision=decide([
    passingDocument('linux')
  ]);
  assert.equal(decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.ok(decision.unresolved.some(value=>value.includes('win32')));
});

test('security axes marked not measured prevent a GO receipt',()=>{
  const linux=passingDocument('linux');
  linux.summary.securityAxes.dynamicInstrumentation.coo='not-measured';
  const decision=decide([
    linux,passingDocument('win32')
  ]);
  assert.equal(decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.ok(decision.unresolved.some(value=>value.includes('not-measured')));
});

test('missing security-axis categories cannot pass',()=>{
  const linux=passingDocument('linux');
  delete linux.summary.securityAxes.dynamicInstrumentation;
  const decision=decide([linux,passingDocument('win32')]);
  assert.equal(decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.ok(decision.unresolved.some(value=>value.includes(
    'missing security axis dynamicInstrumentation')));
});

test('missing per-mode security-axis evidence cannot pass',()=>{
  const linux=passingDocument('linux');
  delete linux.summary.securityAxes.staticReconstruction.coo;
  const decision=decide([linux,passingDocument('win32')]);
  assert.equal(decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.ok(decision.unresolved.some(value=>value.includes(
    'security axis staticReconstruction is missing coo')));
});

test('nested objects cannot substitute for scalar security-axis statuses',()=>{
  const linux=passingDocument('linux');
  linux.summary.securityAxes.staticReconstruction.coo={status:'resisted'};
  const decision=decide([linux,passingDocument('win32')]);
  assert.equal(decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.ok(decision.unresolved.some(value=>value.includes(
    'staticReconstruction.coo must be a string status')));
});

test('not-applicable cannot replace a required resistance measurement',()=>{
  const linux=passingDocument('linux');
  linux.summary.securityAxes.staticReconstruction.coo='not-applicable';
  const decision=decide([linux,passingDocument('win32')]);
  assert.equal(decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.ok(decision.unresolved.some(value=>value.includes(
    'not applicable where a result is required')));
});

test('attacked-mode inventory must agree with per-mode attack evidence',()=>{
  const linux=passingDocument('linux');
  linux.summary.attackedModes=[];
  const decision=decide([linux,passingDocument('win32')]);
  assert.equal(decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.ok(decision.unresolved.some(value=>value.includes(
    'attacked-mode inventory disagrees')));
});

test('unexpected artifact filenames cannot substitute for platform receipts',()=>{
  const documents=[passingDocument('linux'),passingDocument('win32')];
  const hashes=artifactHashesFor(documents);
  hashes[0].name='untrusted-linux.json';
  const decision=evaluateAcceptance(
    successfulJobs(),documents,candidateSha,hashes,[],passingBudgetEvidence()
  );
  assert.equal(decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.ok(decision.unresolved.some(value=>value.includes(
    'Unexpected evidence artifact filename')));
  assert.ok(decision.unresolved.some(value=>value.includes(
    'Missing required evidence artifact release-evidence-Linux.json')));
});


test('missing raw SCO/SNO CPU artifacts prevent acceptance',()=>{
  const decision=decide([
    passingDocument('linux'),passingDocument('win32')
  ],successfulJobs(),passingAttackerEvidence(),[]);
  assert.equal(decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.ok(decision.unresolved.some(value=>value.includes(
    'Missing required raw performance artifact sco-batch-Linux/sco-batch-Linux.json')));
});

test('a raw SCO CPU pair above 2.5x vetoes acceptance even if the producer count is stale',async()=>{
  const budgetEvidence=passingBudgetEvidence();
  const artifact=budgetEvidence.find(item=>
    item.name==='sco-batch-Linux/sco-batch-Linux.json');
  assert.ok(artifact);
  const row=artifact.document.rows[0];
  row.rawCpuMs.batched[0]=row.rawCpuMs.native[0]*2.6;
  const result=await runCli([
    passingDocument('linux'),passingDocument('win32')
  ],{budgetEvidence});
  assert.equal(result.status,1);
  assert.equal(result.decision.verdict,'RELEASE-BLOCKED');
  assert.ok(result.decision.blockers.some(/** @param {string} value */ value=>value.includes(
    'observed SCO CPU pair(s) above 2.5x')));
});

test('SNO selected-leaf raw CPU breaches are not hidden by application averages',()=>{
  const budgetEvidence=passingBudgetEvidence();
  const artifact=budgetEvidence.find(item=>
    item.name==='sno-resident-Linux/sno-resident-Linux.json');
  assert.ok(artifact);
  const row=artifact.document.leafRows[0];
  row.snoCpuMs[0]=row.nativeCpuMs[0]*2.6;
  const decision=decide([
    passingDocument('linux'),passingDocument('win32')
  ],successfulJobs(),passingAttackerEvidence(),budgetEvidence);
  assert.equal(decision.verdict,'RELEASE-BLOCKED');
  assert.ok(decision.blockers.some(value=>value.includes(
    'observed SNO CPU pair(s) above 2.5x')));
});

test('raw performance receipts from a different candidate SHA block acceptance',()=>{
  const budgetEvidence=passingBudgetEvidence();
  budgetEvidence[0].document.sourceCommit='b'.repeat(40);
  const decision=decide([
    passingDocument('linux'),passingDocument('win32')
  ],successfulJobs(),passingAttackerEvidence(),budgetEvidence);
  assert.equal(decision.verdict,'RELEASE-BLOCKED');
  assert.ok(decision.blockers.some(value=>value.includes(
    'not pinned to the dispatched candidate SHA')));
});

test('raw performance receipts from a floating Node version remain inconclusive',()=>{
  const budgetEvidence=passingBudgetEvidence();
  budgetEvidence[0].document.node='v22.23.5';
  const decision=decide([
    passingDocument('linux'),passingDocument('win32')
  ],successfulJobs(),passingAttackerEvidence(),budgetEvidence);
  assert.equal(decision.verdict,'RESEARCH-INCONCLUSIVE');
  assert.ok(decision.unresolved.some(value=>value.includes(
    'does not use pinned Node v22.23.4')));
});
