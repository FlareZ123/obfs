const {test}=require('node:test');
const {obfuscateFiles}=require('../src');
const {parse,walk}=require('../src/ast');
const {collectBindings}=require('../src/properties');

test('debug exported factory declaration shapes',()=>{
  const cases=[
    'export const makeState=()=>({secretField:17});',
    'export const makeState=function makeState(){return {secretField:17};};',
    'export function makeState(){return {secretField:17};}'
  ];
  for(const factory of cases){
    const ast=parse(factory,'module');
    const statement=ast.body[0];
    const declaration=statement.declaration;
    const entry=declaration.type==='VariableDeclaration'?declaration.declarations[0]:null;
    const fn=entry?entry.init:declaration;
    const binding=entry?entry.id:declaration.id;
    let extraReference=false;
    walk(ast,node=>{
      if(node.type==='Identifier'&&node.name==='makeState'&&node!==binding)
        extraReference=true;
    });
    const files=[
      {path:'state.mjs',sourceType:'module',code:factory},
      {path:'main.mjs',sourceType:'module',code:'import {makeState} from "./state.mjs";const value=makeState();console.log(value.secretField);'}
    ];
    const output=obfuscateFiles(files,{mode:'coo',seed:'factory-debug',closedWorld:true,strings:false,identifiers:false});
    console.log(JSON.stringify({
      factory,statementType:statement.type,declarationType:declaration.type,
      declarationKind:declaration.kind,entryCount:declaration.declarations?.length,
      entryIdType:entry?.id.type,initType:entry?.init.type,fnType:fn.type,
      bodyType:fn.body.type,params:fn.params.length,async:fn.async,generator:fn.generator,
      bindingCount:collectBindings(ast).get('makeState'),extraReference,
      crossFile:output.crossFile,outputState:output.files.find(x=>x.path==='state.mjs')?.code,
      outputMain:output.files.find(x=>x.path==='main.mjs')?.code
    }));
  }
});
