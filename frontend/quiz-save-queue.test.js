import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnswerQueue } from './quiz-save-queue.js';
test('sends the newest answer after an earlier save completes',async()=>{let release;const sent=[];const first=new Promise(resolve=>{release=resolve;});const q=createAnswerQueue(async(id,value)=>{sent.push(value);if(sent.length===1)await first;});q.set('q','old');const saving=q.flush();q.set('q','new');release();assert.equal(await saving,true);assert.deepEqual(sent,['old','new']);assert.equal(q.size,0);});
test('preserves the latest unsaved answer after a failure for retry',async()=>{let fail=true;const sent=[];const q=createAnswerQueue(async(id,value)=>{sent.push(value);if(fail)throw Error('offline');});q.set('q','old');assert.equal(await q.flush(),false);q.set('q','new');fail=false;assert.equal(await q.flush(),true);assert.deepEqual(sent,['old','new']);assert.equal(q.size,0);});
