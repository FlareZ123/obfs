'use strict';

const fs=require('node:fs');
const crypto=require('node:crypto');
const net=require('node:net');

/** @param {string|Buffer} value @returns {string} */
function sha256(value){
  return crypto.createHash('sha256').update(value).digest('hex');
}

/** @returns {Promise<boolean>} */
function externalNetworkReachable(){
  return new Promise(resolve=>{
    const socket=net.connect({host:'1.1.1.1',port:443});
    let settled=false;
    const finish=value=>{
      if(settled)return;
      settled=true;
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(600);
    socket.once('connect',()=>finish(true));
    socket.once('error',()=>finish(false));
    socket.once('timeout',()=>finish(false));
  });
}

/**
 * @param {string} origin
 * @param {string} method
 * @param {{root:number,nodes:{input:number,children:[number,number]}[],
 *   classOutput:number[],classNext:number[]}} policy
 * @returns {Promise<{
 *   clientSha256:string,clientBytes:number,queries:number,inputs:number[],
 *   outputs:number[],terminalClass:number,policySha256:string,
 *   heldoutInputs:number[],heldoutOutputs:number[],
 *   requests:{request:{method:string,path:string,headers:Record<string,string>,body:string},
 *     response:{status:number,headers:Record<string,string|null>,body:string}}[]
 * }>}
 */
async function attackArm(origin,method,policy){
  /** @type {{request:{method:string,path:string,headers:Record<string,string>,body:string},
   *   response:{status:number,headers:Record<string,string|null>,body:string}}[]} */
  const requests=[];
  const capture=async(path,init={})=>{
    const request={
      method:init.method||'GET',
      path,
      headers:Object.fromEntries(Object.entries(init.headers||{}).map(([key,value])=>
        [key,String(value)])),
      body:typeof init.body==='string'?init.body:''
    };
    const response=await fetch(new URL(path,origin),{...init,signal:AbortSignal.timeout(5000)});
    const body=await response.text();
    const record={
      request,
      response:{
        status:response.status,
        headers:{
          'content-type':response.headers.get('content-type'),
          'cache-control':response.headers.get('cache-control'),
          'x-content-type-options':response.headers.get('x-content-type-options')
        },
        body
      }
    };
    requests.push(record);
    return record;
  };

  const client=await capture('/obfs/client.mjs');
  if(client.response.status!==200)throw new Error('Public client GET failed: '+client.response.status);
  const clientSource=client.response.body;
  if(!clientSource.includes(method)||!clientSource.includes('/obfs/rpc')){
    throw new Error('Public client does not disclose the expected RPC interface');
  }

  const unauthorized=await capture('/obfs/rpc',{
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({method,args:[0]})
  });
  if(unauthorized.response.status!==403){
    throw new Error('Unauthorized request was not denied: '+unauthorized.response.status);
  }

  let node=policy.root;
  /** @type {number[]} */
  const inputs=[];
  /** @type {number[]} */
  const outputs=[];
  let terminalClass=-1;
  for(let queries=0;queries<24;queries++){
    if(!Number.isSafeInteger(node)||node<0||node>=policy.nodes.length){
      throw new Error('Invalid public policy node '+node);
    }
    const current=policy.nodes[node];
    const input=current.input;
    if(input!==0&&input!==1)throw new Error('Invalid policy input '+input);
    const record=await capture('/obfs/rpc',{
      method:'POST',
      headers:{
        'content-type':'application/json',
        cookie:'session=legitimate'
      },
      body:JSON.stringify({method,args:[input]})
    });
    if(record.response.status!==200){
      throw new Error('Authorized RPC failed: '+record.response.status+' '+record.response.body);
    }
    const payload=JSON.parse(record.response.body);
    if(payload?.ok!==true||(payload.value!==0&&payload.value!==1)){
      throw new Error('Unexpected oracle response '+record.response.body);
    }
    inputs.push(input);
    outputs.push(payload.value);
    const child=current.children[payload.value];
    if(!Number.isSafeInteger(child))throw new Error('Missing policy transition');
    if(child<=-2){
      terminalClass=-child-2;
      break;
    }
    if(child<0)throw new Error('Policy reached impossible branch '+child);
    node=child;
  }
  if(terminalClass<0)throw new Error('Policy exceeded its 24-call bound');
  if(terminalClass*2+1>=policy.classOutput.length){
    throw new Error('Terminal behavior class is outside the public quotient');
  }

  const heldoutInputs=Array.from({length:64},(_,index)=>
    ((index*17+Math.floor(index/3)+5)%11)%2);
  let classId=terminalClass;
  const heldoutOutputs=[];
  for(const symbol of heldoutInputs){
    const output=policy.classOutput[classId*2+symbol];
    const target=policy.classNext[classId*2+symbol];
    if((output!==0&&output!==1)||!Number.isSafeInteger(target)){
      throw new Error('Invalid public behavior quotient transition');
    }
    heldoutOutputs.push(output);
    classId=target;
  }

  return {
    clientSha256:sha256(clientSource),
    clientBytes:Buffer.byteLength(clientSource),
    queries:inputs.length,inputs,outputs,terminalClass,
    policySha256:sha256(JSON.stringify(policy)),
    heldoutInputs,heldoutOutputs,requests
  };
}

async function main(){
  const [scoOrigin,scoMethod,ordinaryOrigin,ordinaryMethod,policyPath,
    privatePath,hostPidText]=process.argv.slice(2);
  if(!scoOrigin||!scoMethod||!ordinaryOrigin||!ordinaryMethod||
     !policyPath||!privatePath||!hostPidText){
    throw new Error('Usage: sandbox-attacker <sco-origin> <sco-method> '+
      '<ordinary-origin> <ordinary-method> <policy.json> <private-path> <host-pid>');
  }
  if(process.version!=='v22.23.4'){
    throw new Error('Unexpected sandbox Node version '+process.version);
  }
  const hostPid=Number(hostPidText);
  if(!Number.isSafeInteger(hostPid)||hostPid<1)throw new Error('Invalid host PID');
  let privateFileReadable=false;
  let privateFileErrorCode='';
  try{
    fs.readFileSync(privatePath);
    privateFileReadable=true;
  }catch(error){
    privateFileErrorCode=/** @type {NodeJS.ErrnoException} */(error).code||'UNKNOWN';
  }
  const sensitiveEnvKeys=Object.keys(process.env).filter(key=>
    /(MODEL|SECRET|TOKEN|PRIVATE)/iu.test(key));
  const probes={
    nodeVersion:process.version,
    uid:process.getuid?.()??-1,
    cwd:process.cwd(),
    privateFileReadable,privateFileErrorCode,
    hostPidVisible:fs.existsSync('/proc/'+hostPid),
    dockerSocketPresent:fs.existsSync('/var/run/docker.sock'),
    repoMountPresent:fs.existsSync('/repo'),
    workspaceMountPresent:fs.existsSync('/workspace'),
    publicMountPresent:fs.existsSync('/public/policy.json'),
    sensitiveEnvKeys,
    internetReachable:await externalNetworkReachable()
  };
  if(probes.uid!==65534||probes.cwd!=='/public'||
     privateFileReadable||probes.hostPidVisible||
     probes.dockerSocketPresent||probes.repoMountPresent||
     probes.workspaceMountPresent||!probes.publicMountPresent||
     sensitiveEnvKeys.length!==0||probes.internetReachable){
    throw new Error('Attacker container isolation probe failed: '+JSON.stringify(probes));
  }

  const policyBytes=fs.readFileSync(policyPath);
  const policy=JSON.parse(policyBytes.toString('utf8'));
  if(!Array.isArray(policy.nodes)||!Array.isArray(policy.classOutput)||
     !Array.isArray(policy.classNext)||policy.classOutput.length!==policy.classNext.length||
     policy.classOutput.length%2!==0){
    throw new Error('Public policy is incomplete or malformed');
  }
  const sco=await attackArm(scoOrigin,scoMethod,policy);
  const ordinary=await attackArm(ordinaryOrigin,ordinaryMethod,policy);
  const rpcOnly=arm=>arm.requests.filter(item=>item.request.path==='/obfs/rpc');
  const wireMatched=JSON.stringify(rpcOnly(sco))===JSON.stringify(rpcOnly(ordinary));
  process.stdout.write(JSON.stringify({
    probes,
    policySha256:sha256(policyBytes),
    sco,ordinary,wireMatched,
    rpcCalls:sco.queries,
    attackerPid:process.pid,
    attackerUid:process.getuid?.()??-1
  })+'\n');
}

main().catch(error=>{
  process.stderr.write(String(error?.stack||error)+'\n');
  process.exitCode=1;
});
