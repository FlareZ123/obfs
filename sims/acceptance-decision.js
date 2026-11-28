'use strict';

const crypto=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const {
  EXPECTED_NODE_VERSION,REQUIRED_BUDGET_ARTIFACTS,validateBudgetEvidence
}=require('./acceptance-budget-evidence');

const REQUIRED_JOBS=Object.freeze([
  'full-validation',
  'matched-minifier',
  'sco-equal-trust',
  'sco-cpu',
  'sno-cpu',
  'application-challenge',
  'application-sco',
  'adversarial-applications'
]);
const REQUIRED_PLATFORMS=Object.freeze(['linux','win32']);
const REQUIRED_DIMENSIONS=Object.freeze([
  'semanticParity',
  'positiveYield',
  'staticResistance',
  'dynamicResistance',
  'integrityResistance',
  'environmentAdmission',
  'attackerAdvantage',
  'computeBudget'
]);

const REQUIRED_SECURITY_AXES=Object.freeze([
  'staticReconstruction',
  'dynamicInstrumentation',
  'unauthorizedModification',
  'environmentControl',
  'authorizedServiceRelay'
]);
const REQUIRED_SECURITY_MODES=Object.freeze(['coo','sno','sco']);

const JSIMPLIFIER_COMMIT='eaa72ae63758957ac95b2f5e3391fefb96827987';
const REQUIRED_ATTACKER_ARTIFACTS=Object.freeze([
  Object.freeze({name:'jsimplifier-Linux/jsimplifier-Linux.json',kind:'jsimplifier',platform:'linux'}),
  Object.freeze({name:'jsimplifier-Windows/jsimplifier-Windows.json',kind:'jsimplifier',platform:'win32'}),
  Object.freeze({name:'four-way-cross-runtime-Linux/four-way-cross-runtime-Linux.json',kind:'four-way',platform:'linux'}),
  Object.freeze({name:'sco-equal-trust-Linux/sco-equal-trust-Linux.json',kind:'sco-equal-trust',platform:'linux'}),
  Object.freeze({name:'sco-equal-trust-Windows/sco-equal-trust-Windows.json',kind:'sco-equal-trust',platform:'win32'}),
  Object.freeze({name:'sco-equal-trust-browser-Linux/sco-equal-trust-browser-Linux.json',kind:'sco-equal-trust-browser',platform:'linux'})
]);
const REQUIRED_ARTIFACTS=Object.freeze([
  Object.freeze({name:'release-evidence-Linux.json',platform:'linux'}),
  Object.freeze({name:'release-evidence-Windows.json',platform:'win32'})
]);

/** @param {unknown} value @returns {value is Record<string,unknown>} */
function isRecord(value){
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}

/**
 * @typedef {{
 *   verdict:'RELEASE-GO'|'RELEASE-BLOCKED'|'RESEARCH-INCONCLUSIVE',
 *   candidateSha:string|null,
 *   platforms:string[],
 *   blockers:string[],
 *   unresolved:string[],
 *   jobResults:Record<string,string>,
 *   artifactHashes:Array<{name:string,sha256:string,platform:string}>,
 *   attackerArtifactHashes:Array<{name:string,sha256:string}>,
 *   budgetArtifactHashes:Array<{name:string,sha256:string,platform:string}>
 * }} AcceptanceDecision
 */

/**
 * A workflow job being green only means that its evidence producer ran.
 * A GO additionally requires two exact-source, cross-platform, machine-readable
 * receipts proving every security, correctness, yield and compute dimension.
 *
 * @param {unknown} jobResultsValue
 * @param {unknown} documentsValue
 * @param {string} expectedSha
 * @param {unknown} artifactHashesValue
 * @param {unknown} attackerEvidenceValue
 * @returns {AcceptanceDecision}
 */
function evaluateAcceptance(jobResultsValue,documentsValue,expectedSha,artifactHashesValue,attackerEvidenceValue,budgetEvidenceValue){
  /** @type {string[]} */
  const blockers=[];
  /** @type {string[]} */
  const unresolved=[];
  /** @type {string[]} */
  const platforms=[];
  /** @type {Record<string,string>} */
  const jobResults={};
  /** @type {Array<{name:string,sha256:string,platform:string}>} */
  const artifactHashes=[];
  /** @type {Array<{name:string,sha256:string}>} */
  const attackerArtifactHashes=[];
  const suppliedJobs=isRecord(jobResultsValue)?jobResultsValue:{};

  const documents=Array.isArray(documentsValue)?documentsValue:[];
  if(!Array.isArray(documentsValue)){
    unresolved.push('Evidence artifact collection is not an array');
  }
  if(documents.length!==REQUIRED_PLATFORMS.length){
    unresolved.push('Expected exactly two platform evidence artifacts; found '+
      documents.length);
  }

  if(!Array.isArray(artifactHashesValue)){
    unresolved.push('Exact evidence artifact hashes are missing');
  }else{
    const seenNames=new Set();
    for(const [index,raw] of artifactHashesValue.entries()){
      if(!isRecord(raw)||typeof raw.name!=='string'||
         typeof raw.sha256!=='string'||typeof raw.platform!=='string'){
        unresolved.push('Artifact hash record '+index+' is malformed');
        continue;
      }
      if(!/^[0-9a-f]{64}$/u.test(raw.sha256)){
        unresolved.push('Artifact '+raw.name+' has a malformed SHA-256');
      }
      if(seenNames.has(raw.name)){
        blockers.push('Duplicate artifact hash record for '+raw.name);
      }
      seenNames.add(raw.name);
      artifactHashes.push({
        name:raw.name,sha256:raw.sha256,platform:raw.platform
      });
    }
    if(artifactHashes.length!==documents.length){
      unresolved.push('Artifact hash count does not match the parsed evidence count');
    }
    const requiredByName=/** @type {Map<string,string>} */ (new Map(REQUIRED_ARTIFACTS.map(item=>[
      item.name,item.platform
    ])));
    const seenRequiredNames=new Set();
    for(const item of artifactHashes){
      const expectedPlatform=requiredByName.get(item.name);
      if(expectedPlatform===undefined){
        unresolved.push('Unexpected evidence artifact filename '+item.name);
      }else{
        seenRequiredNames.add(item.name);
        if(item.platform!==expectedPlatform){
          blockers.push('Evidence artifact '+item.name+
            ' claims platform '+item.platform+' instead of '+expectedPlatform);
        }
      }
    }
    for(const required of REQUIRED_ARTIFACTS){
      if(!seenRequiredNames.has(required.name)){
        unresolved.push('Missing required evidence artifact '+required.name);
      }
    }
  }

  const attackerRecords=Array.isArray(attackerEvidenceValue)?attackerEvidenceValue:[];
  if(!Array.isArray(attackerEvidenceValue)){
    unresolved.push('Attacker evidence collection is not an array');
  }
  if(attackerRecords.length!==REQUIRED_ATTACKER_ARTIFACTS.length){
    unresolved.push('Expected '+REQUIRED_ATTACKER_ARTIFACTS.length+
      ' retained attacker evidence artifacts; found '+attackerRecords.length);
  }
  const attackerByName=new Map();
  for(const [index,raw] of attackerRecords.entries()){
    if(!isRecord(raw)||typeof raw.name!=='string'||
       typeof raw.sha256!=='string'||!Object.hasOwn(raw,'document')){
      unresolved.push('Attacker artifact record '+index+' is malformed');
      continue;
    }
    if(!/^[0-9a-f]{64}$/u.test(raw.sha256)){
      unresolved.push('Attacker artifact '+raw.name+' has a malformed SHA-256');
    }
    if(attackerByName.has(raw.name)){
      blockers.push('Duplicate attacker artifact record for '+raw.name);
    }
    attackerByName.set(raw.name,raw);
    attackerArtifactHashes.push({name:raw.name,sha256:raw.sha256});
  }
  const requiredAttackerNames=new Set(REQUIRED_ATTACKER_ARTIFACTS.map(item=>item.name));
  for(const name of attackerByName.keys()){
    if(!requiredAttackerNames.has(name)){
      unresolved.push('Unexpected attacker evidence artifact '+name);
    }
  }
  for(const required of REQUIRED_ATTACKER_ARTIFACTS){
    const record=attackerByName.get(required.name);
    if(!record){
      unresolved.push('Missing required attacker evidence artifact '+required.name);
      continue;
    }
    const evidence=record.document;
    const prefix='Attacker evidence '+required.name;
    if(!isRecord(evidence)){
      unresolved.push(prefix+' is not a JSON object');
      continue;
    }
    if(required.kind==='jsimplifier'){
      if(evidence.toolCommit!==JSIMPLIFIER_COMMIT){
        blockers.push(prefix+' is not from the pinned JSIMPLIFIER commit');
      }
      if(evidence.candidateSourceCommit!==expectedSha){
        blockers.push(prefix+' is not pinned to the dispatched candidate SHA');
      }
      if(evidence.node!==EXPECTED_NODE_VERSION){
        unresolved.push(prefix+' does not use pinned Node '+EXPECTED_NODE_VERSION);
      }
      if(evidence.platform!==required.platform){
        blockers.push(prefix+' claims the wrong platform');
      }
      if(!isRecord(evidence.dependencyPreparation)||
         evidence.dependencyPreparation.removedUnusedGeminiJs!==true||
         evidence.dependencyPreparation.sourceImportPatched!==true){
        unresolved.push(prefix+' does not contain the verified dependency and relative-import preparation receipt');
      }
      for(const field of ['sourceImportOriginalSha256','sourceImportPatchedSha256']){
        if(typeof evidence[field]!=='string'||!/^[0-9a-f]{64}$/u.test(evidence[field])){
          unresolved.push(prefix+' is missing the '+field+' provenance hash');
        }
      }
      if(!isRecord(evidence.results)){
        unresolved.push(prefix+' is missing static attacker results');
      }else{
        const minified=evidence.results.minified;
        const published=evidence.results.published;
        const minifiedBest=isRecord(minified)?minified.best:null;
        const publishedBest=isRecord(published)?published.best:null;
        if(!isRecord(minifiedBest)||typeof minifiedBest.cloneSucceeded!=='boolean'||
           !isRecord(publishedBest)||typeof publishedBest.cloneSucceeded!=='boolean'){
          unresolved.push(prefix+' is missing comparable minified and published clone results');
        }else if(publishedBest.cloneSucceeded===true){
          blockers.push(prefix+' successfully reconstructs the published obfuscated graph');
        }else if(minifiedBest.cloneSucceeded!==true){
          unresolved.push(prefix+' does not establish an incremental advantage over minification');
        }
      }
    }else if(required.kind==='four-way'){
      if(evidence.sourceCommit!==expectedSha){
        blockers.push(prefix+' is not pinned to the dispatched candidate SHA');
      }
      if(evidence.node!==EXPECTED_NODE_VERSION){
        unresolved.push(prefix+' does not use pinned Node '+EXPECTED_NODE_VERSION);
      }
      if(evidence.platform!==required.platform){
        blockers.push(prefix+' claims the wrong platform');
      }
      if(evidence.sourceHashesMatch!==true){
        unresolved.push(prefix+' does not bind the same emitted graph across runtimes');
      }
      if(evidence.staticAttackerVerdict==='reconstructed'){
        blockers.push(prefix+' demonstrates static reconstruction');
      }else if(evidence.staticAttackerVerdict!=='resisted'){
        unresolved.push(prefix+' does not establish resistance to the matched static attacker');
      }
      if(evidence.candidateChoice==='reject'){
        blockers.push(prefix+' rejects the candidate against the matched minifier');
      }else if(evidence.candidateChoice!=='accept'){
        unresolved.push(prefix+' does not accept the candidate against the matched minifier');
      }
      if(evidence.candidateAttackAdvantage==='contradicted'){
        blockers.push(prefix+' contradicts the claimed attacker advantage');
      }else if(evidence.candidateAttackAdvantage!=='supported'){
        unresolved.push(prefix+' has no supported attacker-advantage result');
      }
      if(evidence.candidateAuditStatus!=='externally-audited'){
        unresolved.push(prefix+' has no trusted external attacker-cost audit');
      }
      if(evidence.strictComputeBudget==='sample-breached'){
        blockers.push(prefix+' exceeds the strict matched compute budget');
      }else if(evidence.strictComputeBudget!=='sample-supported'){
        unresolved.push(prefix+' has no supported strict compute-budget result');
      }
    }else{
      if(evidence.sourceCommit!==expectedSha){
        blockers.push(prefix+' is not pinned to the dispatched candidate SHA');
      }
      if(evidence.platform!==required.platform){
        blockers.push(prefix+' claims the wrong platform');
      }
      if(evidence.node!==EXPECTED_NODE_VERSION){
        unresolved.push(prefix+' does not use pinned Node '+EXPECTED_NODE_VERSION);
      }
      if(evidence.heldoutOutputsMatched!==true||
         evidence.oneObservedWireBatchPerVariant!==true||
         !isRecord(evidence.generated)||evidence.generated.cloned!==32||
         !isRecord(evidence.ordinaryMinified)||evidence.ordinaryMinified.cloned!==32){
        unresolved.push(prefix+' lacks the matched 32-case generated/minified relay witness');
      }
      if(required.kind==='sco-equal-trust-browser'){
        if(!isRecord(evidence.chromium)||evidence.chromium.executed!==true||
           evidence.chromium.heldoutCount!==32||
           evidence.chromium.cookieHttpOnly!==true){
          unresolved.push(prefix+' lacks the real Chromium HttpOnly-cookie relay witness');
        }
      }else if(evidence.chromium!==null){
        unresolved.push(prefix+' unexpectedly claims a browser witness in the non-browser job');
      }
    }
  }

  for(const name of REQUIRED_JOBS){
    const result=suppliedJobs[name];
    if(typeof result==='string')jobResults[name]=result;
    if(result!=='success'){
      blockers.push('Required workflow job '+name+' did not succeed ('+
        String(result===undefined?'missing':result)+')');
    }
  }

  const shaValid=/^[0-9a-f]{40}$/u.test(expectedSha);
  if(!shaValid)unresolved.push('Expected candidate SHA is missing or malformed');

  const seenPlatforms=new Set();
  for(const [index,raw] of documents.entries()){
    const prefix='Evidence artifact '+index;
    if(!isRecord(raw)){
      unresolved.push(prefix+' is not a JSON object');
      continue;
    }

    const platform=raw.platform;
    if(typeof platform!=='string'||!REQUIRED_PLATFORMS.includes(platform)){
      unresolved.push(prefix+' has an unsupported or missing platform');
    }else{
      if(seenPlatforms.has(platform)){
        blockers.push('Duplicate evidence artifact for platform '+platform);
      }
      seenPlatforms.add(platform);
      platforms.push(platform);
    }

    if(raw.node!==EXPECTED_NODE_VERSION){
      unresolved.push(prefix+' does not use pinned Node '+EXPECTED_NODE_VERSION);
    }
    if(typeof platform==='string'&&
       !artifactHashes.some(item=>item.platform===platform)){
      unresolved.push(prefix+' has no matching retained artifact hash');
    }

    if(raw.source!=='sims/release-evidence-gate.js'){
      unresolved.push(prefix+' has an unknown evidence producer');
    }
    if(typeof raw.sourceCommit!=='string'||raw.sourceCommit!==expectedSha){
      blockers.push(prefix+' is not pinned to the dispatched candidate SHA');
    }
    if(raw.node!=='v22.23.4'){
      unresolved.push(prefix+' does not use the pinned Node v22.23.4 runtime');
    }

    const summary=raw.summary;
    if(!isRecord(summary)){
      unresolved.push(prefix+' is missing its evidence summary');
      continue;
    }

    if(summary.verdict==='RELEASE-BLOCKED'){
      blockers.push(prefix+' reports RELEASE-BLOCKED');
    }else if(summary.verdict!=='RELEASE-GO'){
      unresolved.push(prefix+' does not report an explicit RELEASE-GO verdict');
    }

    if(!Array.isArray(summary.attackedModes)){
      unresolved.push(prefix+' is missing the attacked-mode inventory');
    }else{
      const attackedModes=/** @type {unknown[]} */ (summary.attackedModes);
      const disallowed=attackedModes.filter(mode=>mode!=='sco');
      if(disallowed.length!==0){
        blockers.push(prefix+' reports non-relay attacks in modes: '+
          disallowed.map(String).join(', '));
      }
    }

    if(!isRecord(summary.attackEvidence)){
      unresolved.push(prefix+' is missing per-mode attacker evidence');
    }else{
      for(const mode of ['coo','sno','sco']){
        const evidence=summary.attackEvidence[mode];
        if(!isRecord(evidence)){
          unresolved.push(prefix+' is missing '+mode+' attacker evidence');
          continue;
        }
        if(mode!=='sco'){
          if(evidence.verdict==='demonstrated-functional-clone'){
            blockers.push(prefix+' reports a demonstrated '+mode+' functional clone');
          }else if(evidence.verdict!=='resisted-within-budget'){
            unresolved.push(prefix+' has no bounded resistance receipt for '+mode);
          }
          continue;
        }

        // A legitimate SCO request/response relay is not source extraction.
        // Keep oracle cloning, private-source extraction and token bypass as
        // separate claims, matching the repository's SCO threat model.
        if(evidence.sameAccountFunctionalReplay!==true){
          if(evidence.verdict==='demonstrated-functional-clone'){
            blockers.push(prefix+' reports an SCO clone not identified as an authorized relay');
          }else{
            unresolved.push(prefix+' does not classify the SCO functional replay');
          }
        }else if(evidence.verdict!=='demonstrated-functional-clone'){
          unresolved.push(prefix+' does not identify the observed authorized SCO replay as a demonstrated relay');
        }
        for(const field of ['privateSourceExtraction','unauthorizedTokenBypass']){
          const status=evidence[field];
          if(status===true||status==='demonstrated'){
            blockers.push(prefix+' reports SCO '+field);
          }else if(status!=='resisted-within-budget'){
            unresolved.push(prefix+' has no bounded SCO '+field+' receipt');
          }
        }
      }
    }

    if(Array.isArray(summary.attackedModes)&&isRecord(summary.attackEvidence)){
      const reported=[...summary.attackedModes].sort();
      const observed=Object.entries(summary.attackEvidence)
        .filter(([,evidence])=>isRecord(evidence)&&
          evidence.verdict==='demonstrated-functional-clone')
        .map(([mode])=>mode).sort();
      if(JSON.stringify(reported)!==JSON.stringify(observed)){
        unresolved.push(prefix+' attacked-mode inventory disagrees with per-mode evidence');
      }
    }

    if(!isRecord(summary.securityAxes)){
      unresolved.push(prefix+' is missing the independent security-axis matrix');
    }else{
      const suppliedAxes=Object.keys(summary.securityAxes);
      for(const axis of REQUIRED_SECURITY_AXES){
        if(!Object.hasOwn(summary.securityAxes,axis)){
          unresolved.push(prefix+' is missing security axis '+axis);
        }
      }
      for(const axis of suppliedAxes){
        if(!REQUIRED_SECURITY_AXES.includes(axis)){
          unresolved.push(prefix+' contains unknown security axis '+axis);
        }
      }
      for(const axis of REQUIRED_SECURITY_AXES){
        const values=summary.securityAxes[axis];
        if(!isRecord(values)){
          unresolved.push(prefix+' security axis '+axis+' is not a mode map');
          continue;
        }
        for(const mode of REQUIRED_SECURITY_MODES){
          if(!Object.hasOwn(values,mode)){
            unresolved.push(prefix+' security axis '+axis+' is missing '+mode);
          }else if(typeof values[mode]!=='string'){
            unresolved.push(prefix+' security axis '+axis+'.'+mode+
              ' must be a string status');
          }
        }
        for(const mode of Object.keys(values)){
          if(!REQUIRED_SECURITY_MODES.includes(mode)){
            unresolved.push(prefix+' security axis '+axis+' has unknown mode '+mode);
          }
        }
      }
      const relay=summary.securityAxes.authorizedServiceRelay;
      if(isRecord(relay)){
        if(relay.coo!=='not-applicable'||relay.sno!=='not-applicable'){
          unresolved.push(prefix+' must mark non-SCO service relay as not-applicable');
        }
        if(relay.sco!=='legitimate-token-relay-reproduces-output'){
          unresolved.push(prefix+' is missing the explicit authorized SCO relay classification');
        }
      }
      /**
       * @param {unknown} value
       * @param {string} location
       */
      const inspectAxes=(value,location)=>{
        if(typeof value==='string'){
          if(value==='not-applicable'){
            if(location==='securityAxes.authorizedServiceRelay.coo'||
               location==='securityAxes.authorizedServiceRelay.sno')return;
            unresolved.push(prefix+' security axis '+location+
              ' is not applicable where a result is required');
            return;
          }
          if(value==='legitimate-token-relay-reproduces-output'){
            if(location==='securityAxes.authorizedServiceRelay.sco')return;
            blockers.push(prefix+' security axis '+location+
              ' misclassifies an authorized SCO relay');
            return;
          }
          if(value==='resisted'||value==='resisted-within-budget'||
             value==='passed')return;
          if(/not-measured|not-established|unmeasured|inconclusive/iu.test(value)){
            unresolved.push(prefix+' security axis '+location+' is '+value);
          }else{
            blockers.push(prefix+' security axis '+location+' is not a passing state ('+
              value+')');
          }
          return;
        }
        if(Array.isArray(value)){
          value.forEach((child,i)=>inspectAxes(child,location+'['+i+']'));
          return;
        }
        if(isRecord(value)){
          for(const [key,child] of Object.entries(value)){
            inspectAxes(child,location+'.'+key);
          }
          return;
        }
        unresolved.push(prefix+' security axis '+location+' has no explicit status');
      };
      inspectAxes(summary.securityAxes,'securityAxes');
    }

    const receipt=summary.acceptance;
    if(!isRecord(receipt)){
      unresolved.push(prefix+' is missing the explicit acceptance receipt');
    }else{
      if(receipt.candidateSha!==expectedSha){
        blockers.push(prefix+' acceptance receipt names a different candidate SHA');
      }
      if(receipt.decision==='NO-GO'){
        blockers.push(prefix+' acceptance receipt explicitly says NO-GO');
      }else if(receipt.decision!=='GO'){
        unresolved.push(prefix+' acceptance receipt is not an explicit GO');
      }
      if(!isRecord(receipt.dimensions)){
        unresolved.push(prefix+' acceptance receipt has no dimension map');
      }else{
        for(const dimension of REQUIRED_DIMENSIONS){
          const status=receipt.dimensions[dimension];
          if(status==='failed'){
            blockers.push(prefix+' acceptance dimension '+dimension+' failed');
          }else if(status!=='passed'){
            unresolved.push(prefix+' acceptance dimension '+dimension+
              ' is missing or unmeasured');
          }
        }
      }
    }

    const performance=summary.performance;
    if(!isRecord(performance)){
      unresolved.push(prefix+' is missing performance evidence');
      continue;
    }

    for(const mode of ['coo','sno','sco']){
      const budget=performance[mode];
      if(!isRecord(budget)){
        unresolved.push(prefix+' is missing '+mode+' budget evidence');
      }else if(budget.verdict==='sample-exceeded'){
        blockers.push(prefix+' '+mode+' budget exceeded');
      }else if(budget.verdict!=='sample-supported'){
        unresolved.push(prefix+' '+mode+' budget is not sample-supported');
      }
    }

    for(const name of ['crossModeFamilywise','computeBoundaryFamilywise','snoPostInit']){
      const budget=performance[name];
      if(!isRecord(budget)){
        unresolved.push(prefix+' is missing '+name+' compute evidence');
        continue;
      }
      if(budget.verdict==='sample-exceeded'||
         budget.strictObservedVerdict==='sample-exceeded'||
         (typeof budget.observedOverBudgetPairs==='number'&&
          budget.observedOverBudgetPairs>0)||
         budget.observedSampleHasOverBudgetPair===true){
        blockers.push(prefix+' '+name+' contains a strict over-budget observation');
      }else if(budget.verdict!=='sample-supported'||
               budget.strictObservedVerdict!=='no-observed-exceedances'){
        unresolved.push(prefix+' '+name+' is not a fully supported strict-budget result');
      }
    }
  }

  const budgetEvaluation=validateBudgetEvidence(budgetEvidenceValue,expectedSha);
  blockers.push(...budgetEvaluation.blockers);
  unresolved.push(...budgetEvaluation.unresolved);

  for(const required of REQUIRED_PLATFORMS){
    if(!seenPlatforms.has(required)){
      unresolved.push('Missing platform evidence for '+required);
    }
  }

  const verdict=blockers.length>0?'RELEASE-BLOCKED':
    unresolved.length>0?'RESEARCH-INCONCLUSIVE':'RELEASE-GO';
  return {
    verdict,
    candidateSha:shaValid?expectedSha:null,
    platforms:platforms.sort(),
    blockers,
    unresolved,
    jobResults,
    artifactHashes,
    attackerArtifactHashes,
    budgetArtifactHashes:budgetEvaluation.artifactHashes
  };
}

/**
 * Read the current workflow's uploaded evidence and fail closed.
 * @returns {Promise<void>}
 */
async function main(){
  const expectedSha=process.env.OBFS_ACCEPTANCE_EXPECTED_SHA||'';
  const directory=process.env.OBFS_ACCEPTANCE_EVIDENCE_DIR||'release-evidence';
  const attackerDirectory=process.env.OBFS_ACCEPTANCE_ATTACKER_EVIDENCE_DIR||'attacker-evidence';
  const budgetDirectory=process.env.OBFS_ACCEPTANCE_BUDGET_EVIDENCE_DIR||'budget-evidence';
  const outputPath=process.env.OBFS_ACCEPTANCE_DECISION_FILE||
    'acceptance-decision.json';
  const rawJobs=process.env.OBFS_ACCEPTANCE_JOB_RESULTS||'{}';
  const jobResults=JSON.parse(rawJobs);
  /** @type {import('node:fs').Dirent[]} */
  let entries=[];
  try{
    entries=await fs.readdir(directory,{withFileTypes:true});
  }catch(error){
    if(!isRecord(error)||error.code!=='ENOENT')throw error;
  }
  const files=entries.filter(entry=>entry.isFile()&&entry.name.endsWith('.json'))
    .map(entry=>entry.name).sort();
  const documents=[];
  /** @type {Array<{name:string,sha256:string,platform:string}>} */
  const artifactHashes=[];
  for(const name of files){
    let raw;
    try{
      raw=await fs.readFile(path.join(directory,name));
    }catch{
      documents.push(null);
      artifactHashes.push({name,sha256:'',platform:'unknown'});
      continue;
    }
    const sha256=crypto.createHash('sha256').update(raw).digest('hex');
    let document;
    try{
      document=JSON.parse(raw.toString('utf8'));
    }catch{
      documents.push(null);
      artifactHashes.push({name,sha256,platform:'unknown'});
      continue;
    }
    documents.push(document);
    artifactHashes.push({
      name,
      sha256,
      platform:isRecord(document)&&typeof document.platform==='string'?
        document.platform:'unknown'
    });
  }
  /** @type {Array<{name:string,sha256:string,document:unknown}>} */
  const attackerEvidence=[];
  for(const required of REQUIRED_ATTACKER_ARTIFACTS){
    const file=path.join(attackerDirectory,...required.name.split('/'));
    let raw;
    try{
      raw=await fs.readFile(file);
    }catch(error){
      if(isRecord(error)&&error.code==='ENOENT')continue;
      throw error;
    }
    let document=null;
    try{
      document=JSON.parse(raw.toString('utf8'));
    }catch{
      // Preserve the malformed artifact hash; the evaluator records it as unresolved.
    }
    attackerEvidence.push({
      name:required.name,
      sha256:crypto.createHash('sha256').update(raw).digest('hex'),
      document
    });
  }
  /** @type {Array<{name:string,sha256:string,document:unknown}>} */
  const budgetEvidence=[];
  for(const required of REQUIRED_BUDGET_ARTIFACTS){
    const file=path.join(budgetDirectory,...required.name.split('/'));
    let raw;
    try{
      raw=await fs.readFile(file);
    }catch(error){
      if(isRecord(error)&&error.code==='ENOENT')continue;
      throw error;
    }
    let document=null;
    try{
      document=JSON.parse(raw.toString('utf8'));
    }catch{
      // Preserve the malformed artifact hash; the evaluator records it as unresolved.
    }
    budgetEvidence.push({
      name:required.name,
      sha256:crypto.createHash('sha256').update(raw).digest('hex'),
      document
    });
  }
  const decision=evaluateAcceptance(
    jobResults,documents,expectedSha,artifactHashes,attackerEvidence,budgetEvidence
  );
  const output=JSON.stringify(decision,null,2)+'\n';
  await fs.writeFile(outputPath,output);
  process.stdout.write('ACCEPTANCE_DECISION '+JSON.stringify(decision)+'\n');
  if(decision.verdict!=='RELEASE-GO'){
    process.stderr.write('Candidate acceptance failed closed: '+
      decision.verdict+'\n');
    process.exitCode=1;
  }
}

if(require.main===module){
  main().catch(error=>{
    process.stderr.write(String(error.stack||error)+'\n');
    process.exitCode=1;
  });
}

module.exports={evaluateAcceptance,REQUIRED_JOBS,REQUIRED_DIMENSIONS};
