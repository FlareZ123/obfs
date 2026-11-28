'use strict';

const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {test}=require('node:test');
const fs=require('node:fs/promises');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const {transformSync}=require('esbuild');
const {
  createScoHandler,partitionScoAsyncModule,bindScoModuleExports
}=require('../src');
const {computeThreeStateMinimax}=require('../sims/sco-three-state-minimax');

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

/**
 * @param {http.Server} server
 * @param {string} host
 * @returns {Promise<string>}
 */
function listen(server,host){
  return new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,host,()=>{
      const address=server.address();
      if(!address||typeof address==='string'){
        reject(new Error('Expected an ephemeral TCP address'));
        return;
      }
      resolve('http://'+host+':'+address.port);
    });
  });
}

/** @param {http.Server} server @returns {Promise<void>} */
function close(server){
  return new Promise((resolve,reject)=>{
    if(!server.listening){resolve();return;}
    server.close(error=>error?reject(error):resolve());
  });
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
 * @param {{next:number[][],output:number[][]}} secret
 * @param {string} host
 * @param {string} label
 * @returns {Promise<{server:http.Server,origin:string,method:string,
 *   state:()=>number,source:string,privateSha256:string,clientSha256:string,
 *   canary:string}>}
 */
async function startSco(secret,host,label){
  const canary='private-three-state-canary-'+label;
  const source=[
    'const model='+JSON.stringify(secret)+';',
    'const privateCanary='+JSON.stringify(canary)+';',
    'let current=0;',
    'export async function step(symbol){',
    'if(!Number.isInteger(symbol)||symbol<0||symbol>=2)throw TypeError("symbol");',
    'const old=current;current=model.next[old][symbol];',
    'return model.output[old][symbol];',
    '}'
  ].join('\n');
  const partition=partitionScoAsyncModule({
    path:'client.mjs',sourceType:'module',code:source
  },{seed:'agent11-three-state-os-sandbox-'+label,serverOnlyInitialization:true});
  const privateModuleUrl='data:text/javascript;base64,'+
    Buffer.from(source).toString('base64');
  const privateModule=await import(privateModuleUrl);
  /** @type {Record<string,(...args:any[])=>unknown|Promise<unknown>>} */
  const remoteMethods={...bindScoModuleExports(partition,privateModule)};
  const method=partition.methodNames.step;
  if(typeof method!=='string'||! /^[A-Za-z_$][\w$]*$/u.test(method)){
    throw new Error('SCO partition produced an invalid public method name');
  }
  const original=remoteMethods[method];
  if(typeof original!=='function')throw new Error('Missing bound private method');
  let state=0;
  remoteMethods[method]=async symbol=>{
    const value=await original(symbol);
    state=secret.next[state][symbol];
    return value;
  };
  const handler=createScoHandler([partition.clientFile],{
    remoteMethods,
    authorizeRpc:request=>request.headers.cookie==='session=legitimate',
    authorizeOperation:(request,name,args)=>
      request.headers.cookie==='session=legitimate'&&name===method&&
      args.length===1&&typeof args[0]==='number'&&
      Number.isInteger(args[0])&&args[0]>=0&&args[0]<2
  });
  const server=http.createServer(handler);
  try{
    const origin=await listen(server,host);
    const response=await fetch(origin+'/obfs/client.mjs',{signal:AbortSignal.timeout(5000)});
    assert.equal(response.status,200);
    const clientSource=await response.text();
    assert.equal(clientSource.includes(canary),false);
    assert.equal(clientSource.includes(JSON.stringify(secret)),false);
    assert.ok(clientSource.includes(method));
    assert.ok(clientSource.includes('/obfs/rpc'));
    return {
      server,origin,method,state:()=>state,source,
      privateSha256:sha256(source),clientSha256:sha256(clientSource),publicSourceSha256:sha256(clientSource),canary
    };
  }catch(error){
    await close(server);
    throw error;
  }
}

/**
 * @param {{next:number[][],output:number[][]}} secret
 * @param {string} method
 * @param {string} host
 * @returns {Promise<{server:http.Server,origin:string,method:string,
 *   state:()=>number,source:string,clientSha256:string}>}
 */
async function startOrdinary(secret,method,host){
  const source='export async function '+method+'(symbol){'+
    'const response=await fetch("/obfs/rpc",{method:"POST",'+
    'headers:{"content-type":"application/json"},'+
    'body:JSON.stringify({method:'+JSON.stringify(method)+',args:[symbol]})});'+
    'const payload=await response.json();'+
    'if(!response.ok||payload?.ok!==true)throw Error("RPC failed");'+
    'return payload.value}';
  const clientSource=transformSync(source,{
    format:'esm',minify:true,target:'es2022'
  }).code;
  let state=0;
  const respond=(response,status,payload)=>{
    response.writeHead(status,{
      'content-type':'application/json; charset=utf-8',
      'cache-control':'no-store',
      'x-content-type-options':'nosniff'
    });
    response.end(JSON.stringify(payload));
  };
  const server=http.createServer(async(request,response)=>{
    if(request.method==='GET'&&request.url==='/obfs/client.mjs'){
      response.writeHead(200,{
        'content-type':'text/javascript; charset=utf-8',
        'cache-control':'no-store',
        'x-content-type-options':'nosniff'
      });
      response.end(clientSource);
      return;
    }
    if(request.method!=='POST'||request.url!=='/obfs/rpc'){
      response.writeHead(404);response.end();return;
    }
    if(request.headers.cookie!=='session=legitimate'){
      respond(response,403,{ok:false,error:'Forbidden'});
      return;
    }
    /** @type {Buffer[]} */
    const chunks=[];
    for await(const chunk of request)chunks.push(Buffer.from(chunk));
    /** @type {{method?:unknown,args?:unknown}} */
    let query;
    try{query=JSON.parse(Buffer.concat(chunks).toString('utf8'));}
    catch{respond(response,400,{ok:false,error:'Malformed JSON'});return;}
    if(query?.method!==method||!Array.isArray(query.args)||query.args.length!==1||
       typeof query.args[0]!=='number'||!Number.isInteger(query.args[0])||
       query.args[0]<0||query.args[0]>=2){
      respond(response,400,{ok:false,error:'Unknown method or invalid arguments'});
      return;
    }
    const symbol=query.args[0];
    const output=secret.output[state][symbol];
    state=secret.next[state][symbol];
    respond(response,200,{ok:true,value:output});
  });
  const origin=await listen(server,host);
  return {
    server,origin,method,state:()=>state,source,
    clientSha256:sha256(clientSource)
  };
}

function rpcTranscript(arm){
  return arm.requests.filter(item=>item.request.path==='/obfs/rpc');
}

test('Linux container-isolated attacker clones the 24-call SCO oracle against an equal-trust minified control',{
  skip:process.platform!=='linux',
  timeout:600000
},async()=>{
  assert.equal(process.version,'v22.23.4',
    'the host evaluator must use the pinned Node runtime');
  console.log('sandbox: verify pre-pulled pinned image');
  const imageDigest=docker(['image','inspect','--format','{{index .RepoDigests 0}}',IMAGE]).trim();
  assert.ok(imageDigest,'the exact container image digest must be recorded');
  console.log('sandbox: create internal Docker network');
  const networkName='obfs-sco-isolated-'+process.pid+'-'+Date.now();
  docker(['network','create','--driver','bridge','--internal',networkName]);
  const network=JSON.parse(docker(['network','inspect',networkName]))[0];
  assert.equal(network.Internal,true);
  assert.equal(network.Driver,'bridge');
  const gateway=network.IPAM.Config[0].Gateway;
  assert.ok(gateway,'the internal bridge must expose its host gateway');

  const publicDir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-sco-public-'));
  const privateDir=await fs.mkdtemp(path.join(os.tmpdir(),'obfs-sco-private-'));
  const privatePath=path.join(privateDir,'server-private-module.mjs');
  const policyPath=path.join(publicDir,'policy.json');
  const attackerPath=path.join(publicDir,'sco-three-state-os-sandbox-attacker.js');
  await fs.chmod(publicDir,0o755);
  console.log('sandbox: compute exact three-state policy');
  const result=computeThreeStateMinimax({includePolicy:true});
  console.log('sandbox: policy computed; scanning labelled models for a 24-call witness');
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
  await fs.copyFile(path.join(__dirname,'..','sims','sco-three-state-os-sandbox-attacker.js'),attackerPath);
  await fs.chmod(policyPath,0o644);
  await fs.chmod(attackerPath,0o644);

  const worst=findWorstCase(policy.nodes);
  console.log('sandbox: worst-case witness is model '+worst.index);
  const outOfPriorBase=decodeModel(12345);
  const extension=buildOutOfPriorExtension(policy.nodes,outOfPriorBase);
  const cases=[
    {
      name:'worst-case-24',
      modelIndex:worst.index,
      machine:worst.machine,
      expectedTrace:worst.trace,
      expectedHeldoutExact:true,
      priorModel:3
    },
    {
      name:'27-state-out-of-prior',
      modelIndex:null,
      machine:extension.machine,
      expectedTrace:extension.extensionTrace,
      expectedHeldoutExact:false,
      priorModel:3
    }
  ];
  /** @type {http.Server[]} */
  const servers=[];
  /** @type {Record<string,unknown>[]} */
  const receipts=[];
  /** @type {string[]} */
  const containerNames=[];
  try{
    for(const item of cases){
      console.log('sandbox: start service pair '+item.name);
      const sco=await startSco(item.machine,gateway,item.name);
      servers.push(sco.server);
      await fs.writeFile(privatePath,sco.source,{mode:0o600});
      assert.equal(sha256(await fs.readFile(privatePath)),sco.privateSha256);
      const ordinary=await startOrdinary(item.machine,sco.method,gateway);
      servers.push(ordinary.server);
      const containerName='obfs-sco-attacker-'+process.pid+'-'+
        item.name.replace(/[^a-z0-9-]/giu,'-');
      containerNames.push(containerName);
      const command=[
        'run','--name',containerName,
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
        sco.origin,sco.method,
        ordinary.origin,ordinary.method,
        '/public/policy.json',privatePath,String(process.pid)
      ];
      console.log('sandbox: run isolated attacker '+item.name);
      const attacker=JSON.parse(docker(command,120000).trim());
      console.log('sandbox: attacker returned; inspect container and verify transcript');
      assert.deepEqual(attacker.probes.nodeVersion,'v22.23.4');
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
      const scoClientRecord=attacker.sco.requests.find(item=>item.request.path==='/obfs/client.mjs');
      const ordinaryClientRecord=attacker.ordinary.requests.find(item=>item.request.path==='/obfs/client.mjs');
      assert.ok(scoClientRecord&&ordinaryClientRecord);
      assert.equal(sha256(scoClientRecord.response.body),attacker.sco.clientSha256);
      assert.equal(scoClientRecord.response.body.includes(sco.canary),false);
      assert.equal(scoClientRecord.response.body.includes(JSON.stringify(item.machine)),false);
      assert.equal(sha256(ordinaryClientRecord.response.body),attacker.ordinary.clientSha256);
      assert.equal(attacker.ordinary.clientSha256,ordinary.clientSha256);
      assert.equal(sco.privateSha256,sha256(sco.source));
      assert.equal(sco.source.includes(sco.canary),true);
      assert.equal(sco.publicSourceSha256,sco.clientSha256);
      const inspection=JSON.parse(docker(['inspect',containerName]))[0];
      assert.equal(inspection.State.ExitCode,0);
      assert.equal(inspection.Config.User,'65534:65534');
      assert.equal(inspection.HostConfig.ReadonlyRootfs,true);
      assert.ok(inspection.HostConfig.CapDrop.includes('ALL'));
      assert.ok((inspection.HostConfig.SecurityOpt||[]).some(value=>
        value.includes('no-new-privileges')));
      assert.notEqual(inspection.HostConfig.PidMode,'host');
      assert.equal(inspection.HostConfig.NetworkMode,networkName);
      assert.equal(inspection.HostConfig.Privileged,false);
      const bindMounts=inspection.Mounts.filter(mount=>mount.Type==='bind');
      assert.equal(bindMounts.length,1);
      assert.equal(bindMounts[0].Destination,'/public');
      assert.equal(bindMounts[0].RW,false);
      assert.equal(path.resolve(bindMounts[0].Source),path.resolve(publicDir));

      console.log('sandbox: stop servers and check held-out outputs '+item.name);
      const scoFinalState=sco.state();
      const ordinaryFinalState=ordinary.state();
      assert.equal(scoFinalState,ordinaryFinalState);
      await close(sco.server);
      await close(ordinary.server);
      const actualHeldout=outputTrace(item.machine,scoFinalState,attacker.sco.heldoutInputs);
      const heldoutExact=JSON.stringify(actualHeldout)===
        JSON.stringify(attacker.sco.heldoutOutputs);
      assert.equal(heldoutExact,item.expectedHeldoutExact);
      const firstMismatch=heldoutExact?null:attacker.sco.heldoutInputs.findIndex(
        (input,index)=>actualHeldout[index]!==attacker.sco.heldoutOutputs[index]);
      if(item.expectedHeldoutExact){
        assert.deepEqual(actualHeldout,attacker.sco.heldoutOutputs);
        const expectedClass=result.classes[item.modelIndex*3+scoFinalState];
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
        stateCount:item.machine.next.length,priorModel:item.priorModel,
        queries:attacker.sco.queries,inputs:attacker.sco.inputs,
        outputs:attacker.sco.outputs,terminalClass:attacker.sco.terminalClass,
        privateModuleSha256:sco.privateSha256,
        scoPublicClientSha256:sco.clientSha256,
        ordinaryPublicClientSha256:ordinary.clientSha256,
        policySha256:policyHash,
        rpcTranscript:rpcTranscript(attacker.sco),
        unauthorizedResponses:{
          sco:attacker.sco.requests.find(item=>item.request.path==='/obfs/rpc'&&
            item.request.headers.cookie===undefined)?.response,
          ordinary:attacker.ordinary.requests.find(item=>item.request.path==='/obfs/rpc'&&
            item.request.headers.cookie===undefined)?.response
        },
        heldout:{
          inputs:attacker.sco.heldoutInputs,
          predicted:attacker.sco.heldoutOutputs,
          actual:actualHeldout,
          exact:heldoutExact,firstMismatch
        },
        isolation:attacker.probes,
        docker:{
          image:IMAGE,imageDigest,
          user:inspection.Config.User,
          readonlyRootfs:inspection.HostConfig.ReadonlyRootfs,
          droppedCapabilities:inspection.HostConfig.CapDrop,
          securityOptions:inspection.HostConfig.SecurityOpt,
          pidMode:inspection.HostConfig.PidMode||'private-default',
          networkMode:inspection.HostConfig.NetworkMode,
          privileged:inspection.HostConfig.Privileged,
          bindMounts:bindMounts.map(mount=>({
            destination:mount.Destination,readOnly:!mount.RW
          }))
        },
        wireMatched:attacker.wireMatched
      });
      docker(['rm','-f',containerName]);
    }
    const receipt={
      schemaVersion:1,
      sourceCommit:process.env.GITHUB_SHA||null,
      hostNodeVersion:process.version,
      dockerImage:IMAGE,dockerImageDigest:imageDigest,
      network:{driver:network.Driver,internal:network.Internal,gateway},
      policy:{modelCount:result.modelCount,behaviorClasses:result.behaviorClasses,
        minimaxQueries:result.minimaxQueries,policyNodes:result.policyNodes,
        sha256:policyHash},
      cases:receipts
    };
    const artifactDir=path.join(process.cwd(),'artifacts');
    await fs.mkdir(artifactDir,{recursive:true});
    await fs.writeFile(path.join(artifactDir,'sco-three-state-os-sandbox.json'),
      JSON.stringify(receipt,null,2));
    assert.equal(receipts.length,2);
  }finally{
    for(const server of servers)await close(server).catch(()=>{});
    for(const name of containerNames){
      try{docker(['rm','-f',name]);}catch{}
    }
    try{docker(['network','rm',networkName]);}catch{}
    await fs.rm(publicDir,{recursive:true,force:true});
    await fs.rm(privateDir,{recursive:true,force:true});
  }
});
