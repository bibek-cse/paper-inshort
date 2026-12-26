// node tests/edge.cjs — contract checks without downloading the models
const assert = require('node:assert/strict');
global.window={};
require('../assets/edge.js');
const {route, install,files}=window.PaperEdge;
(async()=>{
  for (const name of ['find','compare','save','delete','constructor','save()']){
    const engine={createCompletion:async(prompt,options)=>{
      assert.equal(options.nPredict,1);
      assert(!prompt.includes('<fake>'));
      return name;
    }};
    assert.equal(await route(engine,'<fake>'),['find','compare','save'].includes(name)?name:null);
  }
  let fetched=0;
  global.fetch=async()=>{fetched++;return new Response('invalid')};
  const cache={match:async()=>true};
  await install(cache,'mini');
  assert.equal(fetched,0);
  cache.match=async()=>false;
  cache.put=(_,response)=>response.blob();
  await assert.rejects(install(cache,'mini',undefined,()=>{}),/Incomplete/);
  assert.equal(fetched,1);
  assert.equal(files.mini[1]+files.gemma[1]+files.wasm[1],268754228);
  console.log('On-device routing and download tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
