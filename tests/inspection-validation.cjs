const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('../node_modules/typescript');
const cache=new Map();function load(name){const file=path.resolve(__dirname,'../lib',name+'.ts');if(cache.has(file))return cache.get(file);const out={exports:{}};cache.set(file,out.exports);new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>load(id.replace('./','')),out,out.exports);return out.exports}
const {shiftDate,faultValidation}=load('inspection-validation'),{carryIssues}=load('issue-workflow'),{defaultShifts}=load('shifts');
assert.equal(shiftDate('3',defaultShifts,new Date('2026-11-18T20:00:00Z')),'2026-11-18');
assert.equal(shiftDate('3',defaultShifts,new Date('2026-11-19T00:30:00Z')),'2026-11-18');
assert.equal(shiftDate('3',defaultShifts,new Date('2026-11-19T04:59:59Z')),'2026-11-18');
assert.equal(shiftDate('3',defaultShifts,new Date('2026-11-19T05:00:00Z')),'2026-11-19');
assert.equal(shiftDate('1',defaultShifts,new Date('2026-11-19T00:30:00Z')),'2026-11-19');
assert.equal(shiftDate('3',[...defaultShifts.slice(0,2),{id:'3',start:'22:00',end:'06:00'}],new Date('2026-11-19T03:00:00Z')),'2026-11-19');
const item={id:'f',label:'Cooling'},ticket={id:'issue',item_id:'f',group_id:'dc',status:'Open',number:'261118-001',original_note:'No display',ticket_number:'CUSTOMER-7',photos:['saved-photo']};
const carried=carryIssues({},[ticket],'dc');assert.equal(carried.f.note,'');assert.equal(carried.f.ticketNumber,'CUSTOMER-7');assert.equal(carried.f.status,'FAULTY');
assert.equal(faultValidation([item],carried,[ticket],[]).length,1);
assert.equal(faultValidation([item],{f:{status:'FAULTY',note:' No DISPLAY | Outstanding issue: 261118-001 — Open'}},[ticket],[]).length,1);
assert.equal(faultValidation([item],{f:{status:'FAULTY',note:'Replacement approved; waiting for delivery'}},[ticket],[]).length,0);
assert.equal(carryIssues({f:{...carried.f,note:'New progress'}},[ticket],'dc').f.note,'New progress');
assert.equal(faultValidation([item],{f:{status:'Normal'}},[],[]).length,0);
assert.equal(faultValidation([item],{f:{status:'FAULTY',note:'First report; failed display',ticketNumber:''}},[],[]).length,0);
assert.equal(faultValidation([item],{f:{status:'FAULTY',note:' ' }},[],[]).length,1);
console.log('Passed 15 shift-date, fresh-remarks and carry-forward assertions.');
