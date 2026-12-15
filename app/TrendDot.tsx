'use client';

import {useState} from 'react';
import {createPortal} from 'react-dom';
import {formatTrendNumber} from '../lib/cooling-trends-data';

export default function TrendDot({cx,cy,stroke,value,item,date,unit,count,onOpen}:{cx:number;cy:number;stroke:string;value:number;item:{id:string;full:string};date:string;unit:string;count:number;onOpen:(id:string,date:string)=>void}){
 const [anchor,setAnchor]=useState<{left:number;top:number}|null>(null);
 const show=(node:SVGGElement)=>{const r=node.getBoundingClientRect();setAnchor({left:Math.max(8,Math.min(r.left+16,window.innerWidth-288)),top:Math.max(8,Math.min(r.top+16,window.innerHeight-150))})};
 return <g data-reading-id={item.id} data-reading-date={date} className="trend-reading-dot" role="button" tabIndex={0} aria-label={item.full+' '+date+' reading details'} style={{cursor:'pointer'}} onMouseEnter={e=>show(e.currentTarget)} onMouseLeave={()=>setAnchor(null)} onFocus={e=>show(e.currentTarget)} onBlur={()=>setAnchor(null)} onClick={e=>{
 if(e.detail===0){onOpen(item.id,date);return}
 // Enlarged hit areas may overlap: choose the dot nearest the actual pointer.
 const dots=Array.from(e.currentTarget.closest('svg')?.querySelectorAll<SVGGElement>('.trend-reading-dot')||[]);
 const nearest=dots.sort((a,b)=>{const distance=(node:SVGGElement)=>{const r=node.getBoundingClientRect();return Math.hypot(r.left+r.width/2-e.clientX,r.top+r.height/2-e.clientY)};return distance(a)-distance(b)})[0];
 onOpen(nearest?.dataset.readingId||item.id,nearest?.dataset.readingDate||date)
 }} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onOpen(item.id,date)}}}>
 <circle cx={cx} cy={cy} r={12} fill="transparent" pointerEvents="all"/>
 <circle cx={cx} cy={cy} r={9} fill="var(--card)" stroke={stroke} strokeWidth={2} opacity={anchor?1:0} pointerEvents="none"/>
 <circle cx={cx} cy={cy} r={anchor?5:3} fill={anchor?stroke:'var(--card)'} stroke={stroke} strokeWidth={2} pointerEvents="none"/>
 {anchor&&createPortal(<div className="point-tooltip" role="tooltip" style={{position:'fixed',left:anchor.left,top:anchor.top,width:280,maxWidth:'calc(100vw - 16px)',zIndex:1000,pointerEvents:'none'}}><b>{item.full}</b><p>{date} · {formatTrendNumber(value,unit)} {unit}</p><p>Average of {count} readings · Click this dot for details</p></div>,document.body)}
 </g>
}
