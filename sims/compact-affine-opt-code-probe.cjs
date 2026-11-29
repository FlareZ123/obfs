'use strict';

// Minimal V8 code-generation probe matching the old temporary form and the
// new literal-share form. Run with --allow-natives-syntax --trace-opt
// --print-opt-code; this is a compiler diagnostic, not an obfuscation test.
const total=579;
const mask0=123, offset0=total-mask0;
const mask1=-1000, offset1=total-mask1;

function oldF(input){
  const normalized=input|0;
  switch(normalized&1){
    case 0:{const _ac=(normalized+mask0);return (_ac+offset0)|0;}
    case 1:{const _ac=(normalized+mask1);return (_ac+offset1)|0;}
  }
}

function newF(input){
  const normalized=input|0;
  switch(normalized&1){
    case 0:return (normalized+(mask0+offset0))|0;
    case 1:return (normalized+(mask1+offset1))|0;
  }
}

let checksum=0;
for(let i=0;i<1_000_000;i++){
  const a=oldF(i),b=newF(i);
  if(a!==b)throw new Error('Old/new semantic mismatch at '+i);
  checksum^=a;
}
%OptimizeFunctionOnNextCall(oldF);
%OptimizeFunctionOnNextCall(newF);
oldF(2);
newF(2);
console.log('OPT_CODE_PROBE_OK '+JSON.stringify({
  node:process.version,
  oldMatchesNew:true,
  checksum
}));
