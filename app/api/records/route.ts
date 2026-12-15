import {checklistChoices,defaultChoices} from '../../../lib/checklist-choices';
import {shiftDate} from '../../../lib/inspection-validation';
import {validateShifts} from '../../../lib/shifts';
import {normalizeReadingTimes} from '../../../lib/reading-time';
import {readDemoRecords,isDemoRecord} from '../../../lib/demo-settings';
import {readTemplates,readCompany} from '../../../lib/company';
import {notifySavedInspection} from '../../../lib/notify-server';
import {validateFaultPhotos} from '../../../lib/fault-photos';
export const dynamic='force-dynamic';
import {authorize,authorizeRequest,AccessError,readRecords,insertRecord,errorResponse} from '../../../lib/supabase-server';
import {merge,complete,isFiniteReading} from '../../model';
export async function GET(req:Request){try{const client=await authorize(req);if(new URL(req.url).searchParams.get('demo')==='1')return Response.json(await readDemoRecords(client),{headers:{'Cache-Control':'no-store'}});return Response.json((await readRecords(client)).map(r=>JSON.parse(r.payload)).filter(r=>r.kind!=='question'&&!isDemoRecord(r)))}catch(e){return errorResponse(e,'Unable to load saved records')}}
export async function POST(req:Request){try{const {client,user,profile}=await authorizeRequest(req);const x:any=await req.json();if(isDemoRecord(x))throw new AccessError('Demo records cannot be saved as live inspections.',400);if(x.kind==='inspection'&&profile.role==='supervisor')throw new AccessError('Your role does not allow this action.',403);x.name=profile.full_name||profile.email||user.email;if(x.kind==='inspection'){if(!/^[a-f0-9-]{36}$/i.test(x.requestId||''))throw new AccessError('Submission reference is missing. Refresh and retry.',400);
 const previous=await client.from('dc_checklist_records').select('payload,created_by').eq('id',x.requestId).maybeSingle();if(previous.error)throw previous.error;
 if(previous.data){const prior=JSON.parse(previous.data.payload);if(previous.data.created_by!==user.id||prior.kind!=='inspection'||prior.group!==x.group||prior.shift!==x.shift)throw new AccessError('Submission reference already used.',409);return Response.json({...prior,replayed:true})}
 const shiftSettings=await client.from('dc_company_settings').select('shift_schedule').eq('id',true).single();if(shiftSettings.error)throw shiftSettings.error;
 const expectedDate=shiftDate(x.shift,validateShifts(shiftSettings.data.shift_schedule));
 if(x.date!==expectedDate)return Response.json({error:'The shift date has changed. Review the shift date and submit again.'},{status:400});
 if(x.reinspectionOf&&(!x.reinspectionReason?.trim()||x.reinspectionReason.trim().length<5||x.reinspectionReason.trim().length>2000))throw new AccessError('Add a re-inspection reason (5–2000 characters).',400);const group=(await readTemplates(client)).find(g=>g.id===x.group);if(!group||!group.items.length||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||!['1','2','3'].includes(x.shift)||!x.name?.trim()||group.items.some((i:any)=>!complete(i,x.answers?.[i.id])||(i.required!==false&&!['Normal','FAULTY','Under Maintenance','Not applicable'].includes(x.answers?.[i.id]?.status))||x.answers?.[i.id]?.status==='FAULTY'&&!x.answers[i.id].note?.trim()))return Response.json({error:'Complete all checks and add fault details'},{status:400});await validateFaultPhotos(client,user.id,x.group,group.items,x.answers);x.location=group.site;x.areaName=group.name;x.companyName=(await readCompany(client)).name;x.area=group.site+' · '+group.name;x.answers=Object.fromEntries(group.items.map((i:any)=>[i.id,x.answers?.[i.id]||{status:'Not applicable',note:'',temp:'',humidity:'',value:''}]));const schedule=await client.from('dc_company_settings').select('shift_schedule').eq('id',true).single();if(schedule.error)throw schedule.error;x.shiftTiming=validateShifts(schedule.data.shift_schedule).find(s=>s.id===x.shift);x.items=group.items;x.answers=normalizeReadingTimes(x.answers);for(const i of group.items){if(!x.answers[i.id])x.answers[i.id]={status:'Not applicable',note:'',temp:'',humidity:'',value:''};const a=x.answers[i.id];
 if(i.required===false&&!a.status)a.status='Not applicable';
 const choices=checklistChoices(i);
 const chosen=a.choice==null?choices.find(option=>option.status===a.status):choices.find(option=>option.status===a.status&&option.label===a.choice);
 if(!chosen)return Response.json({error:'A checklist choice changed. Refresh and select it again.'},{status:400});
 delete a.choice;
 delete a.choiceStatus;
 if(chosen.label!==defaultChoices.find(option=>option.status===a.status)?.label){a.choice=chosen.label;a.choiceStatus=a.status}
 if(i.type==='humidity'&&!i.reading){delete a.temp;delete a.tempRecordedAt;delete a.tempTimeSource}
 if(i.energyUnit&&a.energy!=null&&a.energy!==''&&!isFiniteReading(a.energy))return Response.json({error:'Enter a valid energy reading'},{status:400});
 if(!i.energyUnit)delete a.energy;
 if(i.type==='number'&&a.value!=null&&a.value!==''&&((typeof a.value!=='string'&&typeof a.value!=='number')||!Number.isFinite(Number(a.value))))return Response.json({error:'Enter a valid number'},{status:400});if(i.type==='date'&&a.value&&!/^\d{4}-\d{2}-\d{2}$/.test(a.value))return Response.json({error:'Enter a valid date'},{status:400})}for(const a of Object.values(x.answers) as any[]){for(const key of ['temp','humidity'])if(a[key]!==''&&a[key]!=null&&(!Number.isFinite(Number(a[key]))||key==='humidity'&&(Number(a[key])<0||Number(a[key])>100)))return Response.json({error:'Invalid reading'},{status:400})}}else if(x.kind==='resolve'){if(!x.item||!x.note?.trim()||!x.name?.trim())return Response.json({error:'Add repair details and your name'},{status:400})}else return Response.json({error:'Invalid record'},{status:400});if(x.kind==='inspection'){
 const result=await client.rpc('dc_submit_inspection',{p_payload:x,p_request:x.requestId});
 if(result.error)throw new AccessError(result.error.message,400);
 if(result.data.duplicate)return Response.json({error:'This checklist has already been submitted for this shift date. View the existing submission, or choose a re-inspection and add a reason.',existingId:result.data.existingId},{status:409});
 const record=result.data.record;return Response.json({...record,replayed:result.data.replayed,...(!result.data.replayed?{notificationStatus:await notifySavedInspection(req,record.id)}:{})});
 }
 const record={...x,id:crypto.randomUUID(),createdAt:Date.now()};await insertRecord(client,{id:record.id,createdAt:record.createdAt,payload:JSON.stringify(record)});const saved=await client.from('dc_checklist_records').select('payload').eq('id',record.id).single();if(saved.error)throw saved.error;return Response.json({...JSON.parse(saved.data.payload),...(record.kind==='inspection'?{notificationStatus:await notifySavedInspection(req,record.id)}:{})})}catch(e){return errorResponse(e,'Could not save. Please try again.')}}
