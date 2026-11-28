'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {spawnSync}=require('node:child_process');

const TOOL_COMMIT='eaa72ae63758957ac95b2f5e3391fefb96827987';
const PACKAGE_DEPENDENCY='^1.0.2';
const PACKAGE_VERSION='1.0.2';
const MIRROR_PREFIX='https://registry.npmmirror.com/';
const GEMINI_PATHS=Object.freeze([
  'node_modules/gemini-js',
  'node_modules/gemini-js/node_modules/@google/generative-ai'
]);

/** @param {string|Buffer} value @returns {string} */
function sha256(value){
  return createHash('sha256').update(value).digest('hex');
}

/**
 * @param {string} root
 * @returns {Promise<string[]>}
 */
async function listSourceFiles(root){
  /** @type {string[]} */
  const files=[];
  /** @param {string} directory @returns {Promise<void>} */
  async function visit(directory){
    for(const entry of await fs.readdir(directory,{withFileTypes:true})){
      const target=path.join(directory,entry.name);
      if(entry.isDirectory()){
        if(entry.name!=='.git'&&entry.name!=='node_modules'){
          await visit(target);
        }
      }else if(entry.isFile()&&/\.(?:[cm]?js|tsx?)$/u.test(entry.name)){
        files.push(target);
      }
    }
  }
  await visit(root);
  return files.sort();
}

/**
 * Prepare the exact pinned JSIMPLIFIER checkout for an npmjs-only CI install.
 *
 * At the pinned commit, gemini-js@1.0.2 is declared and locked but no source
 * file imports or requires it. Gemini functionality imports
 * @google/generative-ai directly, which remains a direct locked dependency.
 * The unused wrapper is absent from npmjs, while its lock URL points at a
 * mirror that this workflow deliberately does not trust. Remove only the
 * exact unused package and its nested dependency; refuse source or lock drift.
 *
 * This mutates only the disposable external checkout used by the workflow.
 * It does not change the pinned Git commit or any repository source file.
 *
 * @param {string} checkout
 * @param {string} [expectedCommit] Defaults to the reviewed pinned commit.
 * @returns {Promise<{
 *  toolCommit:string,
 *  removedDependency:string,
 *  sourceFilesChecked:number,
 *  packageJsonSha256:string,
 *  packageLockSha256:string,
 *  preparedPackageJsonSha256:string,
 *  preparedPackageLockSha256:string,
 *  tsconfigSha256:string,
 *  preparedTsconfigSha256:string,
 *  licenseMetadataMismatch:boolean
 * }>}
 */
async function prepare(checkout,expectedCommit=TOOL_COMMIT){
  const root=path.resolve(checkout);
  const revision=spawnSync('git',['-C',root,'rev-parse','HEAD'],{
    encoding:'utf8'
  });
  assert.equal(revision.status,0,'Unable to verify JSIMPLIFIER checkout revision');
  assert.equal(revision.stdout.trim(),expectedCommit,
    'JSIMPLIFIER checkout is not the reviewed pinned source');

  const packagePath=path.join(root,'package.json');
  const lockPath=path.join(root,'package-lock.json');
  const tsconfigPath=path.join(root,'tsconfig.json');
  const [packageText,lockText,licenseText,tsconfigText]=await Promise.all([
    fs.readFile(packagePath,'utf8'),
    fs.readFile(lockPath,'utf8'),
    fs.readFile(path.join(root,'LICENSE'),'utf8'),
    fs.readFile(tsconfigPath,'utf8')
  ]);
  const packageJson=JSON.parse(packageText);
  const lock=JSON.parse(lockText);

  assert.equal(packageJson.dependencies?.['gemini-js'],PACKAGE_DEPENDENCY,
    'JSIMPLIFIER gemini-js manifest dependency changed');
  assert.equal(packageJson.dependencies?.['@google/generative-ai'],'^0.20.0',
    'Direct Gemini SDK dependency changed');
  assert.equal(lock.lockfileVersion,3,'JSIMPLIFIER lockfile version changed');
  assert.equal(lock.packages?.['']?.dependencies?.['gemini-js'],
    PACKAGE_DEPENDENCY,'JSIMPLIFIER root lock dependency changed');
  assert.equal(lock.packages?.['']?.dependencies?.['@google/generative-ai'],
    '^0.20.0','Direct Gemini SDK lock dependency changed');

  const geminiPackage=lock.packages?.['node_modules/gemini-js'];
  assert.equal(geminiPackage?.version,PACKAGE_VERSION,
    'JSIMPLIFIER gemini-js locked version changed');
  assert.equal(geminiPackage?.resolved,
    MIRROR_PREFIX+'gemini-js/-/gemini-js-1.0.2.tgz',
    'JSIMPLIFIER gemini-js registry location changed');
  assert.deepEqual(
    Object.keys(lock.packages).filter(name=>
      name==='node_modules/gemini-js'||name.startsWith('node_modules/gemini-js/')
    ).sort(),
    [...GEMINI_PATHS].sort(),
    'JSIMPLIFIER gemini-js dependency subtree changed'
  );

  /** @type {string[]} */
  const transitiveReferences=[];
  for(const [name,entry] of Object.entries(lock.packages)){
    if(name==='')continue;
    for(const field of ['dependencies','optionalDependencies',
      'peerDependencies','devDependencies']){
      const dependencies=entry&&typeof entry==='object'?entry[field]:null;
      if(dependencies&&Object.hasOwn(dependencies,'gemini-js')){
        transitiveReferences.push(name+'.'+field);
      }
    }
  }
  assert.deepEqual(transitiveReferences,[],
    'A package other than the root still references gemini-js');

  const sourceFiles=await listSourceFiles(root);
  for(const file of sourceFiles){
    const source=await fs.readFile(file,'utf8');
    assert.ok(!/\bgemini-js\b/u.test(source),
      'Cannot remove gemini-js: source references '+path.relative(root,file));
  }

  const packageJsonSha256=sha256(packageText);
  const packageLockSha256=sha256(lockText);
  const tsconfigSha256=sha256(tsconfigText);
  assert.ok(/"baseUrl"\s*:\s*"\."/u.test(tsconfigText),
    'JSIMPLIFIER baseUrl configuration changed');
  assert.ok(!/"src\/\*"/u.test(tsconfigText),
    'JSIMPLIFIER already has a src path alias; review before patching');
  const pathMapPattern=/"paths"\s*:\s*\{\s*"babel-plugin-transform-beautifier"\s*:\s*\["\/src\/plugins\/babel\/beautifier\.d\.ts"\]\s*\}/u;
  assert.match(tsconfigText,pathMapPattern,
    'JSIMPLIFIER tsconfig path map changed');
  const preparedTsconfigText=tsconfigText.replace(pathMapPattern,
    '"paths": {\n      "babel-plugin-transform-beautifier": ["/src/plugins/babel/beautifier.d.ts"],\n      "src/*": ["./src/*"]\n    }');
  delete packageJson.dependencies['gemini-js'];
  delete lock.packages[''].dependencies['gemini-js'];
  for(const name of GEMINI_PATHS)delete lock.packages[name];

  const preparedPackageText=JSON.stringify(packageJson,null,2)+'\n';
  const preparedLockText=(JSON.stringify(lock,null,2)+'\n')
    .replaceAll(MIRROR_PREFIX,'https://registry.npmjs.org/');
  const preparedPackageJsonSha256=sha256(preparedPackageText);
  const preparedPackageLockSha256=sha256(preparedLockText);
  const preparedTsconfigSha256=sha256(preparedTsconfigText);

  await Promise.all([
    fs.writeFile(packagePath,preparedPackageText,'utf8'),
    fs.writeFile(lockPath,preparedLockText,'utf8'),
    fs.writeFile(tsconfigPath,preparedTsconfigText,'utf8')
  ]);

  const report={
    toolCommit:revision.stdout.trim(),
    removedDependency:'gemini-js@1.0.2 (unused; no source references)',
    sourceFilesChecked:sourceFiles.length,
    packageJsonSha256,
    packageLockSha256,
    preparedPackageJsonSha256,
    preparedPackageLockSha256,
    tsconfigSha256,
    preparedTsconfigSha256,
    licenseMetadataMismatch:packageJson.license==='MIT'&&
      licenseText.includes('GNU GENERAL PUBLIC LICENSE')
  };

  if(process.env.GITHUB_ENV){
    const environment={
      JSIMPLIFIER_SOURCE_COMMIT:report.toolCommit,
      JSIMPLIFIER_PACKAGE_SHA256:report.packageJsonSha256,
      JSIMPLIFIER_LOCK_SHA256:report.packageLockSha256,
      JSIMPLIFIER_PATCHED_PACKAGE_SHA256:report.preparedPackageJsonSha256,
      JSIMPLIFIER_PATCHED_LOCK_SHA256:report.preparedPackageLockSha256,
      JSIMPLIFIER_TSCONFIG_SHA256:report.tsconfigSha256,
      JSIMPLIFIER_PATCHED_TSCONFIG_SHA256:report.preparedTsconfigSha256,
      JSIMPLIFIER_TSCONFIG_ALIAS_ADDED:'true',
      JSIMPLIFIER_GEMINI_DEP_REMOVED:'true',
      JSIMPLIFIER_LICENSE_METADATA_MISMATCH:String(report.licenseMetadataMismatch)
    };
    const lines=Object.entries(environment).map(([key,value])=>key+'='+value);
    await fs.appendFile(process.env.GITHUB_ENV,lines.join('\n')+'\n','utf8');
  }
  return report;
}

if(require.main===module){
  const checkout=process.argv[2];
  if(!checkout)throw new Error('Usage: node sims/prepare-jsimplifier-dependencies.js <checkout>');
  prepare(checkout).then(report=>{
    process.stdout.write('JSIMPLIFIER_INSTALL_PREPARATION '+JSON.stringify(report)+'\n');
  }).catch(error=>{
    process.stderr.write(String(error.stack||error)+'\n');
    process.exitCode=1;
  });
}

module.exports={prepare,sha256,listSourceFiles};
