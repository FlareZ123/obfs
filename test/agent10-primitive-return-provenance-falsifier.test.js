'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { partitionScoSelectedAsyncExports } = require('../src/sco-selective-partition');

/**
 * @param {string} body
 * @param {string} [helper]
 * @returns {ReturnType<typeof partitionScoSelectedAsyncExports>}
 */
function partitionDirect(body,helper='function identity(value) { return value; }') {
  const code = [
    helper,
    `export async function protectedOp() { ${body} }`,
    'export function visible() { return 1; }',
  ].join('\n');

  return partitionScoSelectedAsyncExports(
    { path: 'mixed.mjs', code },
    {
      seed: 'agent33-primitive-return-provenance',
      privateNames: ['protectedOp'],
      privateModuleImports: [],
    },
  );
}

test('SCO refuses primitive prototype reads flowing through a local identity helper', async () => {
  const client = vm.createContext({});
  vm.runInContext(
    "String.prototype.toString = function () { return 'client-patched'; };",
    client,
  );
  vm.runInContext(
    [
      'function identity(value) { return value; }',
      "const text = 'abc';",
      'globalThis.protectedOp = () => identity(text).toString();',
    ].join('\n'),
    client,
  );

  const server = vm.createContext({});
  vm.runInContext(
    [
      'function identity(value) { return value; }',
      "const text = 'abc';",
      'globalThis.protectedOp = () => identity(text).toString();',
    ].join('\n'),
    server,
  );

  const clientResult = await vm.runInContext('protectedOp()', client);
  const serverResult = await vm.runInContext('protectedOp()', server);
  assert.equal(clientResult, 'client-patched');
  assert.equal(serverResult, 'abc');

  assert.throws(
    () => partitionDirect("const text = 'abc'; return identity(text).toString();"),
    /realm-local prototype/u,
  );
});

test('SCO propagates primitive returns through local function declarations, expressions and arrows',()=>{
  const cases=[
    {
      helper:'function identity(value) { return value; }',
      body:"const text='abc'; return identity(text).toString();"
    },
    {
      helper:'const identity = function(value) { return value; };',
      body:"const text='abc'; return identity(text).toString();"
    },
    {
      helper:'const identity = value => value;',
      body:"const text='abc'; return identity(text).toString();"
    },
    {
      helper:'function identity(value) { if(value) return value; return \'fallback\'; }',
      body:"const text='abc'; return identity(text).toString();"
    },
    {
      helper:'function identity(value) { return value; }',
      body:"const text='abc'; const alias=identity(text); return alias.toString();"
    }
  ];
  for(const item of cases){
    assert.throws(()=>partitionDirect(item.body,item.helper),/realm-local prototype/u,
      item.helper+' / '+item.body);
  }
});

test('SCO preserves proven own string reads through local primitive-return helpers',()=>{
  assert.doesNotThrow(()=>partitionDirect("const text='abc'; return identity(text).length;"));
  assert.doesNotThrow(()=>partitionDirect("const text='abc'; return identity(text);"));
});

test('SCO refuses member reads from unknown call results',()=>{
  assert.throws(()=>partitionDirect("return unknown('abc').toString();"),/realm-local prototype/u);
});

test('SCO refuses primitive returns when local helpers are shadowed, reassigned or escaping',()=>{
  const cases=[
    {
      helper:'function identity(value) { return value; } identity = value => ({});',
      body:"const text='abc'; return identity(text).toString();"
    },
    {
      helper:'function identity(value) { return value; } globalThis.savedIdentity=identity;',
      body:"const text='abc'; return identity(text).toString();"
    },
    {
      helper:'async function identity(value) { return value; }',
      body:"const text='abc'; return identity(text).toString();"
    },
    {
      helper:'function identity(value) { if(value) { const value={}; return value; } return value; }',
      body:"const text='abc'; return identity(text).toString();"
    },
    {
      helper:'const shared="module"; function identity(value) { return shared; }',
      body:"const shared='local'; return identity('abc').toString();"
    },
    {
      helper:'function inner(value) { return value; } function identity(inner) { return inner("abc"); }',
      body:"return identity(inner).toString();"
    }
  ];
  for(const item of cases){
    assert.throws(()=>partitionDirect(item.body,item.helper),/Selective SCO/u,
      item.helper+' / '+item.body);
  }
  assert.throws(()=>partitionDirect(
    "function identity(value){return value;} const text='abc'; return identity(text).toString();",''
  ),/Selective SCO/u);
  assert.throws(()=>partitionDirect(
    "const identity=value=>value; const text='abc'; return identity(text).toString();",''
  ),/Selective SCO/u);
});

test('SCO preserves own string reads through a local function declaration',()=>{
  assert.doesNotThrow(()=>partitionDirect(
    "function identity(value){return value;} const text='abc'; return identity(text).length;",''
  ));
});

test('SCO detects realm-local member reads inside primitive-return helpers',()=>{
  assert.throws(()=>partitionDirect(
    "const text='abc'; const result=identity(text); return result.length;",
    'function identity(value) { value.toString(); return value; }'
  ),/realm-local prototype/u);
  assert.throws(()=>partitionDirect(
    "const text='abc'; return identity(text).length;",
    'function identity(value) { return value.toString(); }'
  ),/realm-local prototype/u);
});

test('SCO refuses member reads from local helpers whose return type is not proven',()=>{
  assert.throws(()=>partitionDirect(
    "return makeObject().length;",
    'function makeObject() { return {length:1}; }'
  ),/realm-local prototype/u);
});

test('SCO propagates return provenance through chains of module-local helpers',()=>{
  assert.throws(()=>partitionDirect(
    "const text='abc'; return identity(text).toString();",
    'function inner(value) { return value; } function identity(value) { return inner(value); }'
  ),/realm-local prototype/u);
});

test('SCO scans reachable helper bodies for prototype mutation',()=>{
  assert.throws(()=>partitionDirect(
    "const text='abc'; return identity(text).length;",
    "function identity(value) { String.prototype.toString = function(){return 'patched';}; return value; }"
  ),/Selective SCO/u);
});
