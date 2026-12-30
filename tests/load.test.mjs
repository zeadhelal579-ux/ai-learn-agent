// Measures a representative burst against the disposable local fixture.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import { call, pair, placement } from './support.mjs';

test('13 20 parallel readers with classroom roadmap and dashboard traffic',async()=>{
  const {student,leader}=await pair();
  await call('/api/placement',{...student,body:placement,status:201});
  const times=[];
  const paths=[['/api/roadmap',student],['/api/lessons/tool-interface',student],['/api/leader',leader]];
  for (let batch=0;batch<8;batch++) {
    await Promise.all(Array.from({length:20},async(_,index)=>{
      const [path,session]=paths[(index+batch)%paths.length];
      const start=performance.now();
      await call(path,session);
      times.push(performance.now()-start);
    }));
  }
  const sorted=times.sort((a,b)=>a-b), p95=sorted[Math.ceil(sorted.length*.95)-1];
  console.log(JSON.stringify({requests:times.length,maxConcurrent:20,p95Ms: Math.round(p95),maxMs:Math.round(sorted.at(-1))}));
  assert.ok(p95<1000,'local p95 target under 1 second');
});
