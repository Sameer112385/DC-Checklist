import test from 'node:test';import assert from 'node:assert/strict';import {compileModules} from './compile.mjs';
const {carryIssues,activeIssue}=await compileModules('issues',['issue-workflow']);
const ticket={id:'ticket',number:'261020-006',ticket_number:'PM-123',group_id:'A',item_id:'check',status:'Open',photos:['original']};
test('next checklist carries active fault, original evidence and ticket reference',()=>{const a=carryIssues({},[ticket],'A');assert.equal(a.check.status,'FAULTY');assert.equal(a.check.note,'');assert.equal(a.check.ticketNumber,'PM-123');assert.deepEqual(a.check.photos,['original']);assert.equal(activeIssue([ticket],'A','check').id,'ticket')});
test('only an In progress issue carries forward as Under Maintenance',()=>{
  const draft=carryIssues({},[ticket],'A');
  const inProgress=carryIssues(draft,[{...ticket,status:'In progress'}],'A');
  assert.equal(inProgress.check.status,'Under Maintenance');
  assert.equal(inProgress.check.carriedIssueId,ticket.id);
  assert.equal(carryIssues(inProgress,[{...ticket,status:'Awaiting verification'}],'A').check.status,'FAULTY');
  assert.equal(carryIssues(inProgress,[{...ticket,status:'Closed'}],'A').check.status,'');
});
test('manual maintenance status is carried in the draft without an issue',()=>{
  const draft={check:{status:'Under Maintenance'}};
  assert.deepEqual(carryIssues(draft,[],'A'),draft);
});
test('closed issue and other locations do not force a new checklist fault',()=>{assert.deepEqual(carryIssues({},[{...ticket,status:'Closed'}],'A'),{});assert.deepEqual(carryIssues({},[ticket],'B'),{})});
test('additional observations and new photos survive carry-forward without changing original ticket',()=>{const draft={check:{note:'Awaiting part',photos:['new'],temp:'25'}};assert.deepEqual(carryIssues(draft,[ticket],'A').check,{...draft.check,carriedIssueId:'ticket',status:'FAULTY',ticketNumber:'PM-123'});assert.deepEqual(ticket.photos,['original'])});

test('closure clears carried evidence on an already-open draft and asks for a fresh status',()=>{const draft=carryIssues({},[ticket],'A');const next=carryIssues(draft,[{...ticket,status:'Closed'}],'A');assert.equal(next.check.status,'');assert.deepEqual(next.check.photos,[]);assert.equal(next.check.note,'')});
