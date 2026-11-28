'use strict';

const http=require('node:http');
const crypto=require('node:crypto');
const {transformSync}=require('esbuild');
const {
  createScoHandler,partitionScoAsyncModule,bindScoModuleExports
}=require('../src');

/** @param {string|Buffer} value @returns {string} */
function sha256(value){
  return crypto.createHash('sha256').update(value).digest('hex');
}

/**
 * @param {http.ServerResponse} response
 * @param {number} status
 * @param {Record<string,unknown>} payload
 */
function respondJson(response,status,payload){
  response.writeHead(status,{
    'content-type':'application/json; charset=utf-8',
    'cache-control':'no-store',
    'x-content-type-options':'nosniff'
  });
  response.end(JSON.stringify(payload));
}

/**
 * Start one server-only service. The private model is supplied only to this
 * container's environment and retained in its process; the attacker container
 * receives neither this environment nor the repository mount.
 */
async function main(){
  const mode=process.env.OBFS_MODE;
  const modelText=process.env.OBFS_MODEL_JSON;
  const canary=process.env.OBFS_PRIVATE_CANARY;
  if(!modelText||!canary)throw new Error('Missing server-private model material');
  const secret=JSON.parse(modelText);
  if(!Array.isArray(secret.next)||!Array.isArray(secret.output)){
    throw new TypeError('Invalid private Mealy model');
  }
  /** @type {http.Server} */
  let server;
  /** @type {string} */
  let methodName;
  let privateModuleSha256=null;
  if(mode==='sco'){
    const seed=process.env.OBFS_SEED;
    if(!seed)throw new Error('Missing deterministic SCO seed');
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
    privateModuleSha256=sha256(source);
    const partition=partitionScoAsyncModule({
      path:'client.mjs',sourceType:'module',code:source
    },{seed,serverOnlyInitialization:true});
    methodName=partition.methodNames.step;
    const privateModuleUrl='data:text/javascript;base64,'+
      Buffer.from(source).toString('base64');
    const privateModule=await import(privateModuleUrl);
    /** @type {Record<string,(...args:any[])=>unknown|Promise<unknown>>} */
    const remoteMethods={...bindScoModuleExports(partition,privateModule)};
    if(typeof remoteMethods[methodName]!=='function'){
      throw new Error('Missing server-resident SCO method');
    }
    const handler=createScoHandler([partition.clientFile],{
      remoteMethods,
      authorizeRpc:request=>request.headers.cookie==='session=legitimate',
      authorizeOperation:(request,name,args)=>
        request.headers.cookie==='session=legitimate'&&name===methodName&&
        args.length===1&&typeof args[0]==='number'&&
        Number.isInteger(args[0])&&args[0]>=0&&args[0]<2
    });
    server=http.createServer(handler);
  }else if(mode==='ordinary'){
    methodName=process.env.OBFS_METHOD;
    if(!methodName||! /^[A-Za-z_$][\w$]*$/u.test(methodName)){
      throw new Error('Missing or invalid ordinary-control method name');
    }
    const source='export async function '+methodName+'(symbol){'+
      'const response=await fetch("/obfs/rpc",{method:"POST",'+
      'headers:{"content-type":"application/json"},'+
      'body:JSON.stringify({method:'+JSON.stringify(methodName)+',args:[symbol]})});'+
      'const payload=await response.json();'+
      'if(!response.ok||payload?.ok!==true)throw Error("RPC failed");'+
      'return payload.value}';
    const clientSource=transformSync(source,{
      format:'esm',minify:true,target:'es2022'
    }).code;
    let state=0;
    server=http.createServer(async(request,response)=>{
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
        respondJson(response,403,{ok:false,error:'Forbidden'});
        return;
      }
      /** @type {Buffer[]} */
      const chunks=[];
      for await(const chunk of request)chunks.push(Buffer.from(chunk));
      /** @type {{method?:unknown,args?:unknown}} */
      let query;
      try{query=JSON.parse(Buffer.concat(chunks).toString('utf8'));}
      catch{respondJson(response,400,{ok:false,error:'Malformed JSON'});return;}
      if(query?.method!==methodName||!Array.isArray(query.args)||
         query.args.length!==1||typeof query.args[0]!=='number'||
         !Number.isInteger(query.args[0])||query.args[0]<0||query.args[0]>=2){
        respondJson(response,400,{ok:false,error:'Unknown method or invalid arguments'});
        return;
      }
      const symbol=query.args[0];
      const output=secret.output[state][symbol];
      state=secret.next[state][symbol];
      respondJson(response,200,{ok:true,value:output});
    });
  }else{
    throw new Error('OBFS_MODE must be sco or ordinary');
  }
  server.listen(8080,'0.0.0.0',()=>{
    process.stdout.write('READY '+JSON.stringify({
      ready:true,mode,method:methodName,privateModuleSha256,
      nodeVersion:process.version,port:8080
    })+'\n');
  });
}

main().catch(error=>{
  process.stderr.write(String(error?.stack||error)+'\n');
  process.exitCode=1;
});
