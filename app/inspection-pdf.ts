import {savedChoiceLabel} from '../lib/checklist-choices';
import {answerReadings} from './model';
import {savedTemperatureIssue,temperatureChecklistStatus} from '../lib/high-temperature';
import {shiftLabel,type ShiftTiming} from '../lib/shifts';
import {readingTimeLines,readingTimeNote} from '../lib/reading-time';
import {jsPDF} from 'jspdf';
import {autoTable} from 'jspdf-autotable';
import {items} from './model';

export function createInspectionPdf(records:any[], templates:any[], options:{demo?:boolean; filters?:string; status?:string; font?:string;companyName?:string;logo?:string;shiftSchedule?:ShiftTiming[]}={}) {
  const doc=new jsPDF({orientation:'landscape',compress:true});
  if(options.font){doc.addFileToVFS('Inspector.ttf',options.font);doc.addFont('Inspector.ttf','Inspector','normal');doc.setFont('Inspector','normal');}
  const width=doc.internal.pageSize.getWidth();
  records.forEach((r,index)=>{
    if(index)doc.addPage();
    const g=templates.find(g=>g.id===r.group);
    const companyName=r.companyName||options.companyName;
    const header=[...(companyName?[companyName]:[]),options.demo?'DEMO — DC Daily Checklist':'DC Daily Checklist',
      `Inspection: ${r.date} | ${shiftLabel(r,options.shiftSchedule)} | ${r.location??g?.site??''} | ${r.areaName??g?.name??r.group}`,
      `Inspector: ${r.name??'Not recorded'}`,
      ...(r.revision?[`Amended revision ${r.revision} | By: ${r.amendedBy} | Reason: ${r.amendmentReason}`]:[]),
      `Submitted: ${new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',dateStyle:'medium',timeStyle:'short'}).format(new Date(r.createdAt))} AST`,
      readingTimeNote,
      ...(options.filters?[`Filters: ${options.filters}`]:[])];
    doc.setFontSize(10);
    const lines=header.flatMap(line=>doc.splitTextToSize(line,width-(options.logo?56:28)));
    const headerHeight=14+lines.length*5;
    const checks=items(r,templates).filter((i:any)=>!options.status||r.answers[i.id]?.status===options.status);
    autoTable(doc,{startY:headerHeight,margin:{top:headerHeight,bottom:14,left:14,right:14},
      head:[['Section / check','Status','Temperature °C','Humidity %','Reading date / time (AST)','Answer / remarks']],
      body:checks.map((i:any)=>{const a=r.answers[i.id]??{};return [[i.section,i.label].filter(Boolean).join(' / '),savedChoiceLabel(a,temperatureChecklistStatus(a.status??'—',a.temperatureIssue?.level)),a.temp??'—',a.humidity??'—',readingTimeLines(a,r).join('\n')||'—',[answerReadings(i,a),a.note,savedTemperatureIssue(a)].filter(v=>v!=null&&v!=='').join(' · ')||'—'];}),
      styles:{font:options.font?'Inspector':'helvetica',fontStyle:'normal',fontSize:8,cellPadding:2.5,overflow:'linebreak'},headStyles:{fontStyle:'normal',fillColor:[23,62,76]},
      columnStyles:{0:{cellWidth:65},1:{cellWidth:22},2:{cellWidth:24},3:{cellWidth:22},4:{cellWidth:55}},
      didDrawPage:()=>{if(options.logo){const image=doc.getImageProperties(options.logo),scale=Math.min(20/image.width,16/image.height);doc.addImage(options.logo,options.logo.startsWith('data:image/png')?'PNG':'JPEG',width-34,10,image.width*scale,image.height*scale);}doc.setFontSize(10);doc.text(lines,14,12);doc.setFontSize(8);doc.text(`Inspection ${index+1} of ${records.length} | Page ${doc.getNumberOfPages()}`,14,doc.internal.pageSize.getHeight()-6);}});
  });
  return doc;
}

export async function downloadInspections(records:any[],templates:any[],options:Parameters<typeof createInspectionPdf>[2]={}) {
  if(!records.length)throw new Error('No inspections match these filters.');
  const response=await fetch('/fonts/Inspector-Regular.ttf');
  if(!response.ok)throw new Error('Could not load the PDF font. Please retry.');
  const bytes=new Uint8Array(await response.arrayBuffer());
  let binary='';for(let start=0;start<bytes.length;start+=8192)binary+=String.fromCharCode(...bytes.subarray(start,start+8192));
  const doc=createInspectionPdf(records,templates,{...options,font:btoa(binary)});
  doc.save(records.length===1?`inspection-${records[0].date}-shift-${records[0].shift}.pdf`:'filtered-inspections.pdf');
}
