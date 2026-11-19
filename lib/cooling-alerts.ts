import {hasReading,readingStamp,type ReadingMetric} from './reading-time';
export type CoolingObservation={recordId:string;metric:ReadingMetric;value:number;at:number;source:string;inspector:string;shift:string;date:string;level:'Normal'|'Warning'|'Critical';label:string;location:string;area:string};
export type CoolingAlert={id:string;key:string;metric:ReadingMetric;startedAt:number;latest:CoolingObservation;recoveredAt?:number;peak:'Warning'|'Critical';observations:CoolingObservation[]};
export function coolingLevel(metric:ReadingMetric,value:number):CoolingObservation['level']{
 return metric==='temp'?(value>30?'Critical':value>27?'Warning':'Normal'):(value<30||value>70?'Critical':value<40||value>60?'Warning':'Normal');
}
// Reconstruct durable alert episodes from saved readings. No expiry or issue creation.
// Reading entry time takes precedence over submission time, including overnight shifts.
export function coolingAlerts(records:any[],templates:any[],location='All locations'){
 const streams=new Map<string,CoolingObservation[]>();
 for(const record of records){if(record.kind!=='inspection')continue;
  const group=templates.find(g=>g.id===record.group),site=record.location||group?.site||'Unknown location';
  if(location!=='All locations'&&location!==site)continue;
  for(const item of record.items||group?.items||[]){
   const answer=record.answers?.[item.id];
   // Some old humidity-only templates also carried the temperature flag.
   const humidityOnly=/humidity/i.test(item.label||'')&&!/temperature|temp\.?\b/i.test(item.label||'');
   for(const metric of ['temp','humidity'] as const){
    if(!(metric==='temp'?(item.reading||item.type==='temperature')&&!humidityOnly:(item.humidity||item.type==='humidity'))||!hasReading(answer,metric))continue;
    const value=Number(answer[metric]),stamp=readingStamp(answer,record,metric);if(!Number.isFinite(stamp.at)||metric==='humidity'&&(value<0||value>100))continue;
    const key=JSON.stringify([record.group,item.id,metric]);
    const point:CoolingObservation={recordId:record.id,metric,value,at:stamp.at,source:stamp.source,inspector:record.name||'Not recorded',shift:String(record.shift),date:record.shiftDate||record.date,level:coolingLevel(metric,value),label:item.label,location:site,area:record.areaName||group?.name||record.area||''};
    const points=streams.get(key)||[];points.push(point);streams.set(key,points);
   }
  }
 }
 const active:CoolingAlert[]=[],history:CoolingAlert[]=[];
 for(const [key,points] of streams){let episode:CoolingAlert|undefined;
  points.sort((a,b)=>a.at-b.at||a.recordId.localeCompare(b.recordId));
  for(const point of points){
   if(point.level==='Normal'){if(episode){episode.observations.push(point);episode.latest=point;episode.recoveredAt=point.at;history.push(episode);episode=undefined;}continue;}
   if(!episode)episode={id:key+'|'+point.recordId,key,metric:point.metric,startedAt:point.at,latest:point,peak:point.level,observations:[]};
   episode.latest=point;episode.observations.push(point);if(point.level==='Critical')episode.peak='Critical';
  }
  if(episode)active.push(episode);
 }
 return {active:active.sort((a,b)=>Number(b.latest.level==='Critical')-Number(a.latest.level==='Critical')||b.latest.at-a.latest.at),history:history.sort((a,b)=>b.recoveredAt!-a.recoveredAt!)};
}
