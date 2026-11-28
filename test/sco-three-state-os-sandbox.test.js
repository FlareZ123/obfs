'use strict';

const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {test}=require('node:test');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');

const MODEL_COUNT=46656;
const IMAGE='node:22.23.4-bookworm';

/** @param {string|Buffer} value @returns {string} */
function sha256(value){
  return crypto.createHash('sha256').update(value).digest('hex');
}

/** @param {string[]} args @param {number} [timeout] @returns {string} */
function docker(args,timeout=120000){
  try{
    return execFileSync('docker',args,{
      encoding:'utf8',timeout,maxBuffer:16*1024*1024,
      stdio:['ignore','pipe','pipe']
    });
  }catch(error){
    const failure=/** @type {NodeJS.ErrnoException & {stderr?:Buffer|string}} */(error);
    const stderr=failure.stderr===undefined?'':String(failure.stderr);
    throw new Error('docker '+args.join(' ')+' failed: '+stderr,{cause:error});
  }
}

/** @param {string} name @returns {any} */
function inspectContainer(name){
  return JSON.parse(docker(['inspect',name]))[0];
}

/**
 * @param {string} name
 * @returns {Promise<Record<string,unknown>>}
 */
async function waitForReady(name){
  for(let attempt=0;attempt<150;attempt++){
    const logs=docker(['logs',name]);
    const line=logs.split('\n').find(value=>value.startsWith('READY '));
    if(line)return JSON.parse(line.slice(6));
    const state=inspectContainer(name).State;
    if(state.Status==='exited'||state.Status==='dead'){
      throw new Error('Server container exited before readiness: '+logs);
    }
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw new Error('Timed out waiting for server container '+name+': '+docker(['logs',name]));
}

/**
 * @param {number} index
 * @returns {{next:number[][],output:number[][]}}
 */
function decodeModel(index){
  if(!Number.isSafeInteger(index)||index<0||index>=MODEL_COUNT){
    throw new RangeError('model index must be in [0, 46655]');
  }
  let code=index;
  /** @type {number[][]} */
  const next=[];
  /** @type {number[][]} */
  const output=[];
  for(let state=0;state<3;state++){
    next.push([]);
    output.push([]);
    for(let input=0;input<2;input++){
      const digit=code%6;
      code=Math.floor(code/6);
      next[state][input]=Math.floor(digit/2);
      output[state][input]=digit%2;
    }
  }
  return {next,output};
}

/**
 * @param {{next:number[][],output:number[][]}} machine
 * @param {number} start
 * @param {number[]} inputs
 * @returns {number[]}
 */
function outputTrace(machine,start,inputs){
  let state=start;
  return inputs.map(input=>{
    const output=machine.output[state][input];
    state=machine.next[state][input];
    return output;
  });
}

/**
 * @param {ReadonlyArray<{input:number,children:[number,number]}>} policy
 * @param {{next:number[][],output:number[][]}} machine
 * @returns {{inputs:number[],outputs:number[],terminalClass:number,finalState:number}}
 */
function simulatePolicy(policy,machine){
  let node=0;
  let state=0;
  /** @type {number[]} */
  const inputs=[];
  /** @type {number[]} */
  const outputs=[];
  for(let queries=0;queries<24;queries++){
    const current=policy[node];
    if(!current)throw new Error('Policy node missing: '+node);
    const input=current.input;
    const output=machine.output[state][input];
    inputs.push(input);
    outputs.push(output);
    state=machine.next[state][input];
    const child=current.children[output];
    if(child<=-2)return {inputs,outputs,terminalClass:-child-2,finalState:state};
    if(child<0)throw new Error('Policy reached impossible branch');
    node=child;
  }
  throw new Error('Policy did not terminate within 24 calls');
}

/**
 * @param {ReadonlyArray<{input:number,children:[number,number]}>} policy
 * @returns {{index:number,machine:{next:number[][],output:number[][]},
 *   trace:{inputs:number[],outputs:number[],terminalClass:number,finalState:number}}}
 */
function findWorstCase(policy){
  for(let index=0;index<MODEL_COUNT;index++){
    const machine=decodeModel(index);
    const trace=simulatePolicy(policy,machine);
    if(trace.inputs.length===24)return {index,machine,trace};
  }
  throw new Error('The exact policy has no 24-query witness in the labelled corpus');
}

/**
 * @param {ReadonlyArray<{input:number,children:[number,number]}>} policy
 * @param {{next:number[][],output:number[][]}} base
 * @returns {{machine:{next:number[][],output:number[][]},
 *   baseTrace:{inputs:number[],outputs:number[],terminalClass:number,finalState:number},
 *   extensionTrace:{inputs:number[],outputs:number[],terminalClass:number,finalState:number},
 *   suffix:number[],baseSuffix:number[],extensionSuffix:number[]}}
 */
function buildOutOfPriorExtension(policy,base){
  const baseTrace=simulatePolicy(policy,base);
  const pathStateCount=baseTrace.inputs.length+1;
  const baseOffset=pathStateCount;
  const extension={
    next:Array.from({length:pathStateCount},()=>[0,0]),
    output:Array.from({length:pathStateCount},()=>[0,0])
  };
  for(let index=0;index<baseTrace.inputs.length;index++){
    const input=baseTrace.inputs[index];
    const unused=1-input;
    extension.output[index][input]=baseTrace.outputs[index];
    extension.next[index][input]=index+1;
    extension.output[index][unused]=0;
    extension.next[index][unused]=baseOffset;
  }
  const extensionFinalState=pathStateCount-1;
  extension.output[extensionFinalState]=[1,1];
  extension.next[extensionFinalState]=[baseOffset,baseOffset];
  const baseNext=base.next.map(row=>row.map(target=>baseOffset+target));
  const baseOutput=base.output.map(row=>row.slice());
  baseNext[0][0]=0;
  extension.next.push(...baseNext);
  extension.output.push(...baseOutput);
  const extensionTrace=simulatePolicy(policy,extension);
  assert.deepEqual(extensionTrace.inputs,baseTrace.inputs);
  assert.deepEqual(extensionTrace.outputs,baseTrace.outputs);
  assert.equal(extensionTrace.terminalClass,baseTrace.terminalClass);
  assert.equal(extensionTrace.finalState,extensionFinalState);
  const suffix=[0];
  const baseSuffix=outputTrace(base,baseTrace.finalState,suffix);
  const extensionSuffix=outputTrace(extension,extensionTrace.finalState,suffix);
  assert.notDeepEqual(extensionSuffix,baseSuffix);
  return {machine:extension,baseTrace,extensionTrace,suffix,baseSuffix,extensionSuffix};
}

/**
 * @param {{next:number[][],output:number[][]}} machine
 * @param {string} canary
 * @returns {string}
 */
function privateModuleSource(machine,canary){
  return [
    'const model='+JSON.stringify(machine)+';',
    'const privateCanary='+JSON.stringify(canary)+';',
    'let current=0;',
    'export async function step(symbol){',
    'if(!Number.isInteger(symbol)||symbol<0||symbol>=2)throw TypeError("symbol");',
    'const old=current;current=model.next[old][symbol];',
    'return model.output[old][symbol];',
    '}'
  ].join('\n');
}

/**
 * @param {{name:string,alias:string,mode:'sco'|'ordinary',machine:{next:number[][],output:number[][]},
 *   networkName:string,repoDir:string,method?:string,seed?:string,canary:string}} options
 * @returns {string}
 */
function startServerContainer(options){
  const args=[
    'run','--detach','--name',options.name,
    '--network',options.networkName,
    '--network-alias',options.alias,
    '--user','1000:1000',
    '--read-only',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges:true',
    '--pids-limit=64',
    '--memory=256m',
    '--cpus=1',
    '--tmpfs','/tmp:rw,noexec,nosuid,size=16m',
    '--mount','type=bind,src='+options.repoDir+',dst=/repo,readonly',
    '--workdir','/repo',
    '--env','OBFS_MODE='+options.mode,
    '--env','OBFS_MODEL_JSON='+JSON.stringify(options.machine),
    '--env','OBFS_PRIVATE_CANARY='+options.canary
  ];
  if(options.seed)args.push('--env','OBFS_SEED='+options.seed);
  if(options.method)args.push('--env','OBFS_METHOD='+options.method);
  args.push(IMAGE,'node','/repo/sims/sco-three-state-os-sandbox-server.js');
  return docker(args).trim();
}

/** @param {any} inspection @returns {any[]} */
function bindMounts(inspection){
  return inspection.Mounts.filter(mount=>mount.Type==='bind');
}

/** @param {any} inspection @param {string} networkName @param {string} user
 * @param {string} expectedSource @param {string} expectedDestination */
function assertContainerHardening(inspection,networkName,user,expectedSource,expectedDestination){
  assert.equal(inspection.Config.User,user);
  assert.equal(inspection.HostConfig.ReadonlyRootfs,true);
  assert.ok(inspection.HostConfig.CapDrop.includes('ALL'));
  assert.ok((inspection.HostConfig.SecurityOpt||[]).some(value=>
    value.includes('no-new-privileges')));
  assert.notEqual(inspection.HostConfig.PidMode,'host');
  assert.equal(inspection.HostConfig.NetworkMode,networkName);
  assert.equal(inspection.HostConfig.Privileged,false);
  const mounts=bindMounts(inspection);
  assert.equal(mounts.length,1);
  assert.equal(mounts[0].Destination,expectedDestination);
  assert.equal(mounts[0].RW,false);
  assert.equal(path.resolve(mounts[0].Source),path.resolve(expectedSource));
}

/** @param {{requests:any[]}} arm @returns {any[]} */
function rpcTranscript(arm){
  return arm.requests.filter(item=>item.request.path==='/obfs/rpc');
}

test('Linux container-isolated attacker clones the 24-call SCO oracle against an equal-trust minified control',{
  skip:process.platform!=='linux',
  timeout:600000
},async()=>{
  assert.equal(process.version,'v22.23.4');
  console.log('sandbox: verify pinned container image');
  const imageDigest=docker(['image','inspect','--format','{{index .RepoDigests 0}}',IMAGE]).trim();
  assert.ok(imageDigest);
  const networkName='obfs-sco-isolated-'+process.pid+'-'+Date.now();
  console.log('sandbox: create internal network');
  docker(['network','create','--driver','bridge','--internal',networkName]);
  const network=JSON.parse(docker(['network','inspect',networkName]))[0];
  assert.equal(network.Internal,true);
  assert.equal(network.Driver,'bridge');

  const publicDir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-sco-public-'));
  const privateDir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-sco-private-'));
  const privatePath=path.join(privateDir,'server-private-module.mjs');
  const policyPath=path.join(publicDir,'policy.json');
  const attackerPath=path.join(publicDir,'sco-three-state-os-sandbox-attacker.js');
  await fs.chmod(publicDir,0o755);
  await fs.copyFile(path.join(__dirname,'..','sims','sco-three-state-os-sandbox-attacker.js'),attackerPath);
  await fs.chmod(attackerPath,0o644);

  console.log('sandbox: compute exact three-state policy');
  const {computeThreeStateMinimax}=require('../sims/sco-three-state-minimax');
  const result=computeThreeStateMinimax({includePolicy:true});
  assert.equal(result.modelCount,MODEL_COUNT);
  assert.equal(result.minimaxQueries,24);
  assert.equal(result.policyNodes,13329);
  const policy={
    root:result.rootPolicyNode,
    nodes:result.policy.map(node=>({input:node.input,children:node.children})),
    classOutput:Array.from(result.classOutput),
    classNext:Array.from(result.classNext)
  };
  const policyJson=JSON.stringify(policy);
  const policyHash=sha256(policyJson);
  await fs.writeFile(policyPath,policyJson,{mode:0o644});
  await fs.chmod(policyPath,0o644);
  console.log('sandbox: policy ready; scan for a worst-case model');
  const worst=findWorstCase(policy.nodes);
  console.log('sandbox: worst-case model '+worst.index+' requires 24 calls');
  const baseOutOfPrior=decodeModel(12345);
  const extension=buildOutOfPriorExtension(policy.nodes,baseOutOfPrior);
  const cases=[
    {
      name:'worst-case-24',modelIndex:worst.index,machine:worst.machine,
      expectedTrace:worst.trace,expectedHeldoutExact:true
    },
    {
      name:'27-state-out-of-prior',modelIndex:null,machine:extension.machine,
      expectedTrace:extension.extensionTrace,expectedHeldoutExact:false
    }
  ];
  const repoDir=path.resolve(__dirname,'..');
  /** @type {string[]} */
  const containerNames=[];
  /** @type {Record<string,unknown>[]} */
  const receipts=[];
  try{
    for(const item of cases){
      console.log('sandbox: start SCO and ordinary server containers for '+item.name);
      const canary='private-three-state-canary-'+item.name;
      const source=privateModuleSource(item.machine,canary);
      await fs.writeFile(privatePath,source,{mode:0o600});
      assert.equal(sha256(await fs.readFile(privatePath)),sha256(source));
      const scoName='obfs-sco-server-'+process.pid+'-'+item.name;
      const ordinaryName='obfs-ordinary-server-'+process.pid+'-'+item.name;
      containerNames.push(scoName,ordinaryName);
      startServerContainer({
        name:scoName,alias:'sco',mode:'sco',machine:item.machine,
        networkName,repoDir,seed:'agent11-os-sandbox-'+item.name,canary
      });
      const scoReady=await waitForReady(scoName);
      assert.equal(scoReady.ready,true);
      assert.equal(scoReady.mode,'sco');
      assert.equal(scoReady.nodeVersion,'v22.23.4');
      assert.equal(scoReady.privateModuleSha256,sha256(source));
      assert.equal(typeof scoReady.method,'string');
      startServerContainer({
        name:ordinaryName,alias:'ordinary',mode:'ordinary',machine:item.machine,
        networkName,repoDir,method:String(scoReady.method),canary
      });
      const ordinaryReady=await waitForReady(ordinaryName);
      assert.equal(ordinaryReady.ready,true);
      assert.equal(ordinaryReady.mode,'ordinary');
      assert.equal(ordinaryReady.method,scoReady.method);
      assert.equal(ordinaryReady.privateModuleSha256,null);

      const scoInspection=inspectContainer(scoName);
      const ordinaryInspection=inspectContainer(ordinaryName);
      assertContainerHardening(scoInspection,networkName,'1000:1000',repoDir,'/repo');
      assertContainerHardening(ordinaryInspection,networkName,'1000:1000',repoDir,'/repo');
      const serverPid=Number(scoInspection.State.Pid);
      assert.ok(Number.isSafeInteger(serverPid)&&serverPid>1);
      const attackerName='obfs-sco-attacker-'+process.pid+'-'+item.name;
      containerNames.push(attackerName);
      const attackerCommand=[
        'run','--name',attackerName,
        '--network',networkName,
        '--user','65534:65534',
        '--read-only',
        '--cap-drop=ALL',
        '--security-opt=no-new-privileges:true',
        '--pids-limit=32',
        '--memory=128m',
        '--cpus=1',
        '--tmpfs','/tmp:rw,noexec,nosuid,size=16m',
        '--mount','type=bind,src='+publicDir+',dst=/public,readonly',
        '--workdir','/public',
        IMAGE,
        'node','/public/sco-three-state-os-sandbox-attacker.js',
        'http://sco:8080',String(scoReady.method),
        'http://ordinary:8080',String(ordinaryReady.method),
        '/public/policy.json',privatePath,String(serverPid)
      ];
      console.log('sandbox: run unprivileged attacker container '+item.name);
      const attacker=JSON.parse(docker(attackerCommand,120000).trim());
      const attackerInspection=inspectContainer(attackerName);
      assertContainerHardening(attackerInspection,networkName,'65534:65534',publicDir,'/public');
      assert.equal(attackerInspection.State.ExitCode,0);
      assert.equal(attacker.probes.nodeVersion,'v22.23.4');
      assert.equal(attacker.probes.uid,65534);
      assert.equal(attacker.probes.cwd,'/public');
      assert.equal(attacker.probes.privateFileReadable,false);
      assert.ok(['ENOENT','EACCES'].includes(attacker.probes.privateFileErrorCode));
      assert.equal(attacker.probes.hostPidVisible,false);
      assert.equal(attacker.probes.dockerSocketPresent,false);
      assert.equal(attacker.probes.repoMountPresent,false);
      assert.equal(attacker.probes.workspaceMountPresent,false);
      assert.equal(attacker.probes.publicMountPresent,true);
      assert.deepEqual(attacker.probes.sensitiveEnvKeys,[]);
      assert.equal(attacker.probes.internetReachable,false);
      assert.equal(attacker.policySha256,policyHash);
      assert.equal(attacker.wireMatched,true);
      assert.deepEqual(attacker.sco.inputs,attacker.ordinary.inputs);
      assert.deepEqual(attacker.sco.outputs,attacker.ordinary.outputs);
      assert.deepEqual(rpcTranscript(attacker.sco),rpcTranscript(attacker.ordinary));
      assert.equal(attacker.sco.queries,item.expectedTrace.inputs.length);
      assert.deepEqual(attacker.sco.inputs,item.expectedTrace.inputs);
      assert.deepEqual(attacker.sco.outputs,item.expectedTrace.outputs);
      assert.equal(attacker.sco.terminalClass,item.expectedTrace.terminalClass);
      assert.equal(attacker.ordinary.terminalClass,item.expectedTrace.terminalClass);
      const scoClient=attacker.sco.requests.find(item=>item.request.path==='/obfs/client.mjs');
      const ordinaryClient=attacker.ordinary.requests.find(item=>item.request.path==='/obfs/client.mjs');
      assert.ok(scoClient&&ordinaryClient);
      assert.equal(sha256(scoClient.response.body),attacker.sco.clientSha256);
      assert.equal(sha256(ordinaryClient.response.body),attacker.ordinary.clientSha256);
      assert.equal(scoClient.response.body.includes(canary),false);
      assert.equal(scoClient.response.body.includes(JSON.stringify(item.machine)),false);
      assert.equal(ordinaryClient.response.body.includes(canary),false);
      const scoServerEnv=scoInspection.Config.Env;
      const attackerEnv=attackerInspection.Config.Env;
      assert.ok(scoServerEnv.some(value=>value==='OBFS_MODEL_JSON='+JSON.stringify(item.machine)));
      assert.ok(scoServerEnv.some(value=>value==='OBFS_PRIVATE_CANARY='+canary));
      assert.equal(attackerEnv.some(value=>/(MODEL|SECRET|TOKEN|PRIVATE)/iu.test(value)),false);
      const unauthorizedSco=attacker.sco.requests.find(item=>
        item.request.path==='/obfs/rpc'&&item.request.headers.cookie===undefined);
      const unauthorizedOrdinary=attacker.ordinary.requests.find(item=>
        item.request.path==='/obfs/rpc'&&item.request.headers.cookie===undefined);
      assert.equal(unauthorizedSco?.response.status,403);
      assert.equal(unauthorizedOrdinary?.response.status,403);

      console.log('sandbox: stop server containers before held-out verification '+item.name);
      docker(['stop',scoName]);
      docker(['stop',ordinaryName]);
      console.log('sandbox: stop server containers before held-out verification '+item.name);
      docker(['stop',scoName]);
      docker(['stop',ordinaryName]);
      const finalState=item.expectedTrace.finalState;
      const actualHeldout=outputTrace(item.machine,finalState,attacker.sco.heldoutInputs);
      const heldoutExact=JSON.stringify(actualHeldout)===
        JSON.stringify(attacker.sco.heldoutOutputs);
      assert.equal(heldoutExact,item.expectedHeldoutExact);
      const firstMismatch=heldoutExact?null:attacker.sco.heldoutInputs.findIndex(
        (input,index)=>actualHeldout[index]!==attacker.sco.heldoutOutputs[index]);
      if(item.expectedHeldoutExact){
        assert.deepEqual(actualHeldout,attacker.sco.heldoutOutputs);
        assert.notEqual(item.modelIndex,null);
        const expectedClass=result.classes[item.modelIndex*3+finalState];
        assert.equal(attacker.sco.terminalClass,expectedClass);
        assert.equal(attacker.sco.queries,24);
      }else{
        assert.ok(firstMismatch>=0);
        assert.deepEqual(extension.suffix,[0]);
        assert.deepEqual(extension.baseSuffix,[0]);
        assert.deepEqual(extension.extensionSuffix,[1]);
        assert.equal(attacker.sco.queries,23);
      }
      receipts.push({
        name:item.name,modelIndex:item.modelIndex,
        stateCount:item.machine.next.length,priorStateBound:3,
        queries:attacker.sco.queries,inputs:attacker.sco.inputs,
        outputs:attacker.sco.outputs,terminalClass:attacker.sco.terminalClass,
        privateModuleSha256:scoReady.privateModuleSha256,
        scoPublicClientSha256:attacker.sco.clientSha256,
        ordinaryPublicClientSha256:attacker.ordinary.clientSha256,
        policySha256:policyHash,
        rpcTranscript:rpcTranscript(attacker.sco),
        unauthorizedResponses:{
          sco:unauthorizedSco?.response,
          ordinary:unauthorizedOrdinary?.response
        },
        heldout:{
          inputs:attacker.sco.heldoutInputs,
          predicted:attacker.sco.heldoutOutputs,
          actual:actualHeldout,exact:heldoutExact,firstMismatch
        },
        isolation:attacker.probes,
        containers:{
          server:{
            user:scoInspection.Config.User,
            readonlyRootfs:scoInspection.HostConfig.ReadonlyRootfs,
            droppedCapabilities:scoInspection.HostConfig.CapDrop,
            securityOptions:scoInspection.HostConfig.SecurityOpt,
            networkMode:scoInspection.HostConfig.NetworkMode,
            bindMounts:bindMounts(scoInspection).map(mount=>({
              destination:mount.Destination,readOnly:!mount.RW
            }))
          },
          attacker:{
            user:attackerInspection.Config.User,
            readonlyRootfs:attackerInspection.HostConfig.ReadonlyRootfs,
            droppedCapabilities:attackerInspection.HostConfig.CapDrop,
            securityOptions:attackerInspection.HostConfig.SecurityOpt,
            networkMode:attackerInspection.HostConfig.NetworkMode,
            bindMounts:bindMounts(attackerInspection).map(mount=>({
              destination:mount.Destination,readOnly:!mount.RW
            }))
          }
        },
        wireMatched:attacker.wireMatched
      });
      docker(['rm','-f',attackerName]);
      docker(['rm','-f',scoName]);
      docker(['rm','-f',ordinaryName]);
    }
    const receipt={
      schemaVersion:1,sourceCommit:process.env.GITHUB_SHA||null,
      hostNodeVersion:process.version,dockerImage:IMAGE,dockerImageDigest:imageDigest,
      network:{driver:network.Driver,internal:network.Internal},
      policy:{
        modelCount:result.modelCount,
        behaviorClassCount:new Set(Array.from(result.classes)).size,
        minimaxQueries:result.minimaxQueries,policyNodes:result.policyNodes,
        sha256:policyHash
      },
      cases:receipts
    };
    const artifactDir=path.join(process.cwd(),'artifacts');
    await fs.mkdir(artifactDir,{recursive:true});
    await fs.writeFile(path.join(artifactDir,'sco-three-state-os-sandbox.json'),
      JSON.stringify(receipt,null,2));
    assert.equal(receipts.length,2);
  }finally{
    for(const name of containerNames){
      try{docker(['rm','-f',name]);}catch{}
    }
    try{docker(['network','rm',networkName]);}catch{}
    await fs.rm(publicDir,{recursive:true,force:true});
    await fs.rm(privateDir,{recursive:true,force:true});
  }
});
