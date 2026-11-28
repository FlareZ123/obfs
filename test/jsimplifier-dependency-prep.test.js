'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {test}=require('node:test');
const {prepare}=require('../sims/prepare-jsimplifier-dependencies');

/**
 * @param {string} cwd
 * @param {string[]} args
 * @returns {string}
 */
function git(cwd,args){
  const result=spawnSync('git',['-C',cwd,...args],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  return result.stdout.trim();
}

/**
 * @param {string} [source]
 * @returns {Promise<{root:string,commit:string}>}
 */
async function createFixture(source=`import {GoogleGenerativeAI} from '@google/generative-ai';`){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'jsimplifier-deps-'));
  await fs.mkdir(path.join(root,'src'),{recursive:true});
  const packageJson={
    name:'jsimplifier-fixture',
    version:'1.0.0',
    license:'MIT',
    dependencies:{
      'gemini-js':'^1.0.2',
      '@google/generative-ai':'^0.20.0'
    }
  };
  const lock={
    name:'jsimplifier-fixture',
    version:'1.0.0',
    lockfileVersion:3,
    packages:{
      '':{
        name:'jsimplifier-fixture',
        version:'1.0.0',
        dependencies:{
          'gemini-js':'^1.0.2',
          '@google/generative-ai':'^0.20.0'
        }
      },
      'node_modules/gemini-js':{
        version:'1.0.2',
        resolved:'https://registry.npmmirror.com/gemini-js/-/gemini-js-1.0.2.tgz',
        integrity:'sha512-fixture',
        dependencies:{'@google/generative-ai':'^0.12.0'}
      },
      'node_modules/gemini-js/node_modules/@google/generative-ai':{
        version:'0.12.0',
        resolved:'https://registry.npmmirror.com/@google/generative-ai/-/generative-ai-0.12.0.tgz'
      },
      'node_modules/@google/generative-ai':{
        version:'0.20.0',
        resolved:'https://registry.npmmirror.com/@google/generative-ai/-/generative-ai-0.20.0.tgz'
      }
    }
  };
  await Promise.all([
    fs.writeFile(path.join(root,'package.json'),JSON.stringify(packageJson,null,2)+'\n'),
    fs.writeFile(path.join(root,'package-lock.json'),JSON.stringify(lock,null,2)+'\n'),
    fs.writeFile(path.join(root,'LICENSE'),'GNU GENERAL PUBLIC LICENSE\n'),
    fs.writeFile(path.join(root,'src','unminify.ts'),
      'import { standard } from "src/plugins/standardrize.js";\n'),

    fs.writeFile(path.join(root,'src','gemini.ts'),source+'\n')
  ]);
  const init=spawnSync('git',['init','--quiet',root],{encoding:'utf8'});
  assert.equal(init.status,0,init.stderr);
  git(root,['config','user.name','Acceptance Test']);
  git(root,['config','user.email','acceptance@example.invalid']);
  git(root,['add','.']);
  git(root,['commit','--quiet','-m','fixture']);
  return {root,commit:git(root,['rev-parse','HEAD'])};
}

test('prepares the pinned unused dependency and preserves the direct Gemini SDK',async()=>{
  const {root,commit}=await createFixture();
  const envFile=path.join(root,'github-env.txt');
  const previous=process.env.GITHUB_ENV;
  process.env.GITHUB_ENV=envFile;
  try{
    const report=await prepare(root,commit);
    const pkg=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
    const lock=JSON.parse(await fs.readFile(path.join(root,'package-lock.json'),'utf8'));
    assert.equal(report.toolCommit,commit);
    assert.equal(report.removedDependency,
      'gemini-js@1.0.2 (unused; no source references)');
    assert.ok(report.sourceFilesChecked>=1);
    assert.match(report.packageJsonSha256,/^[0-9a-f]{64}$/u);
    assert.match(report.packageLockSha256,/^[0-9a-f]{64}$/u);
    assert.match(report.preparedPackageJsonSha256,/^[0-9a-f]{64}$/u);
    assert.match(report.preparedPackageLockSha256,/^[0-9a-f]{64}$/u);
    assert.match(report.sourceImportOriginalSha256,/^[0-9a-f]{64}$/u);
    assert.match(report.sourceImportPatchedSha256,/^[0-9a-f]{64}$/u);
    assert.equal(report.licenseMetadataMismatch,true);
    const unminify=await fs.readFile(path.join(root,'src','unminify.ts'),'utf8');
    assert.match(unminify,/from "\.\/plugins\/standardrize\.js"/u);
    assert.doesNotMatch(unminify,/from "src\/plugins\/standardrize\.js"/u);
    assert.equal(pkg.dependencies['gemini-js'],undefined);
    assert.equal(pkg.dependencies['@google/generative-ai'],'^0.20.0');
    assert.equal(lock.packages[''].dependencies['gemini-js'],undefined);
    assert.equal(lock.packages['node_modules/gemini-js'],undefined);
    assert.equal(
      lock.packages['node_modules/gemini-js/node_modules/@google/generative-ai'],
      undefined
    );
    assert.equal(lock.packages['node_modules/@google/generative-ai'].version,'0.20.0');
    assert.ok(!JSON.stringify(lock).includes('registry.npmmirror.com'));
    const env=await fs.readFile(envFile,'utf8');
    assert.match(env,/JSIMPLIFIER_GEMINI_DEP_REMOVED=true/u);
    assert.match(env,/JSIMPLIFIER_PACKAGE_SHA256=[0-9a-f]{64}/u);
    assert.match(env,/JSIMPLIFIER_PATCHED_LOCK_SHA256=[0-9a-f]{64}/u);
    assert.match(env,/JSIMPLIFIER_SOURCE_IMPORT_PATCHED=true/u);
  }finally{
    if(previous===undefined)delete process.env.GITHUB_ENV;
    else process.env.GITHUB_ENV=previous;
    await fs.rm(root,{recursive:true,force:true});
  }
});

test('refuses to remove gemini-js when any source file references it',async()=>{
  const {root,commit}=await createFixture(`import gemini from 'gemini-js';`);
  try{
    await assert.rejects(prepare(root,commit),/Cannot remove gemini-js: source references/u);
    const pkg=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
    assert.equal(pkg.dependencies['gemini-js'],'^1.0.2');
  }finally{
    await fs.rm(root,{recursive:true,force:true});
  }
});

test('refuses manifest or lockfile drift rather than patching a different tool',async()=>{
  const {root,commit}=await createFixture();
  try{
    const packagePath=path.join(root,'package.json');
    const pkg=JSON.parse(await fs.readFile(packagePath,'utf8'));
    pkg.dependencies['gemini-js']='^2.0.0';
    await fs.writeFile(packagePath,JSON.stringify(pkg,null,2)+'\n');
    await assert.rejects(prepare(root,commit),/manifest dependency changed/u);
  }finally{
    await fs.rm(root,{recursive:true,force:true});
  }
});

test('refuses a new transitive gemini-js dependency reference',async()=>{
  const {root,commit}=await createFixture();
  try{
    const lockPath=path.join(root,'package-lock.json');
    const lock=JSON.parse(await fs.readFile(lockPath,'utf8'));
    lock.packages['node_modules/other']={
      version:'1.0.0',
      dependencies:{'gemini-js':'^1.0.2'}
    };
    await fs.writeFile(lockPath,JSON.stringify(lock,null,2)+'\n');
    await assert.rejects(prepare(root,commit),/still references gemini-js/u);
  }finally{
    await fs.rm(root,{recursive:true,force:true});
  }
});
