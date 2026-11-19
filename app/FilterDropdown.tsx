'use client';
import {useEffect,useRef,type DetailsHTMLAttributes} from 'react';
/** Dismiss the menu without changing its parent's selected filter values. */
export default function FilterDropdown(props:DetailsHTMLAttributes<HTMLDetailsElement>){
 const ref=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{const node=ref.current!;
  const outside=(event:PointerEvent)=>{if(node.open&&!event.composedPath().includes(node))node.open=false};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&node.open){event.preventDefault();node.open=false;node.querySelector('summary')?.focus()}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)};
 },[]);
 return <details {...props} ref={ref}/>;
}
