'use client';
export default function SubmissionGuard({existing,reinspection,reason,onReinspection,onReason,onView}:{existing:any;reinspection:boolean;reason:string;onReinspection:(v:boolean)=>void;onReason:(v:string)=>void;onView:()=>void}){
 if(!existing)return null;
 return <div className="submission-guard" role="status"><div><b>This checklist has already been submitted.</b><p>{existing.name} · Shift {existing.shift} · Shift date {existing.shiftDate||existing.date}</p><button type="button" onClick={onView}>View existing submission</button></div><div><label className="reinspection-choice"><input type="checkbox" checked={reinspection} onChange={e=>onReinspection(e.target.checked)}/>This is a genuine re-inspection</label>{reinspection&&<label>Re-inspection reason (required)<textarea maxLength={2000} minLength={5} value={reason} onChange={e=>onReason(e.target.value)} placeholder="Explain why another inspection is needed (at least 5 characters)."/></label>}</div></div>;
}
