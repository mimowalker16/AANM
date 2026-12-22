import test from 'node:test';
import assert from 'node:assert/strict';
import { formatProgress, formatQuizStatus, describeTime } from './quiz-ui.js';
test('progress handles empty and complete question sets',()=>{
 assert.deepEqual(formatProgress(0,0),{answered:0,total:0,percent:0,label:'0 question répondue sur 0'});
 assert.deepEqual(formatProgress(3,3),{answered:3,total:3,percent:100,label:'3 questions répondues sur 3'});
});
test('progress clamps invalid values',()=>assert.equal(formatProgress(8,4).percent,100));
test('quiz status and remaining time have readable French labels',()=>{
 assert.equal(formatQuizStatus('pending_review'),'À corriger');
 assert.equal(describeTime(65),'01:05');
 assert.equal(describeTime(3601),'01:00:01');
});
