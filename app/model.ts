import base from './templates.json';

const basementPowerItems = new Set([
  'g1i14', 'g1i24', 'g1i32', 'g1i33', 'g1i37', 'g1i38',
  'q_5c730887-3795-45f2-a23b-c03400e1cb1d',
  'q_3f702e0e-7525-4a56-8fa0-e42d0cfc8008',
]);

const energyUnits = new Map([
  ['g1i9', 'kWh'], ['g1i21', 'kWh'], ['g3i14', 'kWh'], ['g3i15', 'kWh'],
  ['q_663c6afa-ee61-4419-a5b1-ad55fd89cb24', 'GWh'],
  ['q_1818fece-8c57-4f51-baa6-6eb5726e0746', 'GWh'],
  ['q_c417d558-a787-4797-b8a2-d76cd4a1a7f6', 'GWh'],
  ['q_4e1e9cdf-322b-4854-8f5e-84d9b28305dc', 'GWh'],
]);
const humidityOnlyItems = new Set(['g0i19', 'g0i20', 'g0i21']);

export function answerValue(item: {unit?: string}, value: unknown) {
  if (value == null || value === '') return '';
  return item.unit ? String(value) + ' ' + item.unit : String(value);
}
export function answerReadings(item: {unit?: string; energyUnit?: string}, answer: {value?: unknown; energy?: unknown}) {
  return [answerValue(item, answer.value), answerValue({unit: item.energyUnit}, answer.energy)].filter(Boolean).join(' · ');
}

export function isFiniteReading(value: unknown) {
  return (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') &&
    Number.isFinite(Number(value));
}

export function merge(qs:any[],areas:any[]=[]){const t:any[]=JSON.parse(JSON.stringify([...base,...areas]));for(const q of qs.sort((a,b)=>a.createdAt-b.createdAt)){const g=t.find(g=>g.id===q.group);if(!g)continue;const i=g.items.findIndex((i:any)=>i.id===q.item.id);if(i<0)g.items.push(q.item);else g.items[i]=q.item}
 for (const group of t) {
   group.items = group.items.map((item: any) => {
     const energyUnit = energyUnits.get(item.id);
     if (energyUnit) return {...item, type:'number', unit:'kW', energyUnit, reading:false, humidity:false};
     if (humidityOnlyItems.has(item.id)) return {...item,type:'humidity',reading:false,humidity:true};
     if (basementPowerItems.has(item.id)) return {...item,type:'number',unit:'kW'};
     return item;
   });
 }
 return t;
}
export function items(r:any,t:any[]){return r.items||base.find(g=>g.id===r.group)?.items.filter((i:any)=>r.answers?.[i.id])||[]}
export function complete(i:any,a:any){if(i.required===false||a?.status==='Under Maintenance')return true;if(i.energyUnit)return !!a?.status&&isFiniteReading(a.value)&&isFiniteReading(a.energy);if(!i.type||i.type==='status')return !!a?.status;const k=i.type==='temperature'?'temp':i.type==='humidity'?'humidity':'value';return a?.[k]!=null&&String(a[k]).trim()!==''}
