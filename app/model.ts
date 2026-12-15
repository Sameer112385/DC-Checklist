import base from './templates.json';

const basementPowerItems = new Set([
  'g1i14', 'g1i24', 'g1i32', 'g1i33', 'g1i37', 'g1i38',
  'q_5c730887-3795-45f2-a23b-c03400e1cb1d',
  'q_3f702e0e-7525-4a56-8fa0-e42d0cfc8008',
]);

export function answerValue(item: {unit?: string}, value: unknown) {
  if (value == null || value === '') return '';
  return item.unit ? String(value) + ' ' + item.unit : String(value);
}
export function merge(qs:any[],areas:any[]=[]){const t:any[]=JSON.parse(JSON.stringify([...base,...areas]));for(const q of qs.sort((a,b)=>a.createdAt-b.createdAt)){const g=t.find(g=>g.id===q.group);if(!g)continue;const i=g.items.findIndex((i:any)=>i.id===q.item.id);if(i<0)g.items.push(q.item);else g.items[i]=q.item}
 const basement=t.find(g=>g.id==='1');
 if(basement)basement.items=basement.items.map((item:any)=>basementPowerItems.has(item.id)
   ? {...item,type:'number',unit:'kW'} : item);
 return t;
}
export function items(r:any,t:any[]){return r.items||base.find(g=>g.id===r.group)?.items.filter((i:any)=>r.answers?.[i.id])||[]}
export function complete(i:any,a:any){if(i.required===false||a?.status==='Under Maintenance')return true;if(!i.type||i.type==='status')return !!a?.status;const k=i.type==='temperature'?'temp':i.type==='humidity'?'humidity':'value';return a?.[k]!=null&&String(a[k]).trim()!==''}
