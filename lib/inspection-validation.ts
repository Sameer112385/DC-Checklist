import {defaultShifts,type ShiftTiming} from './shifts';
import {cleanIssueNote} from './issue-history';

export function shiftDate(shift:string,schedule:ShiftTiming[]=defaultShifts,now=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const part=(key:string)=>parts.find(p=>p.type===key)!.value;
 const day=part('year')+'-'+part('month')+'-'+part('day'),clock=part('hour')+':'+part('minute'),timing=schedule.find(s=>s.id===shift);
 return timing&&timing.end<timing.start&&clock<timing.end?new Date(Date.parse(day+'T12:00:00Z')-86400000).toISOString().slice(0,10):day;
}
export const normalizedRemarks=(value:string='')=>cleanIssueNote(value).trim().replace(/\s+/g,' ').toLowerCase();
export function faultValidation(items:any[],answers:any,issues:any[],events:any[]){
 const errors:{item:string;message:string}[]=[];
 for(const item of items){const answer=answers?.[item.id];if(answer?.status!=='FAULTY')continue;
 const note=normalizedRemarks(answer.note),issue=issues.find(t=>t.item_id===item.id&&t.status!=='Closed'&&t.fault_kind!=='high_temperature');
 const previous=issue&&events.filter(e=>e.issue_id===issue.id&&['Reported','Checklist observation'].includes(e.action)).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
 if(!note)errors.push({item:item.id,message:item.label+': enter fault remarks before submitting.'});
 else if(issue&&note===normalizedRemarks(previous?.details?.note||issue.original_note))errors.push({item:item.id,message:item.label+': add fresh remarks describing the latest progress.'});
 }
 return errors;
}
