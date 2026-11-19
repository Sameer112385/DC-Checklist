'use client';
import {useEffect,useSyncExternalStore} from 'react';
import {Sun,Moon} from 'lucide-react';
const key='dc-checklist-theme',event='dc-theme-change';
function saved(){try{const value=localStorage.getItem(key);return value==='light'||value==='dark'?value:null}catch{return null}}
function apply(mode:string){document.documentElement.dataset.theme=mode;document.documentElement.style.colorScheme=mode;window.dispatchEvent(new Event(event))}
export function ThemeController(){useEffect(()=>{const media=window.matchMedia('(prefers-color-scheme: dark)');const refresh=()=>apply(saved()||(media.matches?'dark':'light'));refresh();media.addEventListener('change',refresh);window.addEventListener('storage',refresh);return()=>{media.removeEventListener('change',refresh);window.removeEventListener('storage',refresh)}},[]);return null}
const subscribe=(change:()=>void)=>{window.addEventListener(event,change);return()=>window.removeEventListener(event,change)};
export default function ThemeSwitch(){const dark=useSyncExternalStore(subscribe,()=>document.documentElement.dataset.theme==='dark',()=>false);return <button type="button" className="theme-switch" role="switch" aria-checked={dark} aria-label="Dark mode" title={dark?'Dark mode — switch to light':'Light mode — switch to dark'} onClick={()=>{const mode=dark?'light':'dark';try{localStorage.setItem(key,mode)}catch{}apply(mode)}}>{dark?<Moon size={18}/>:<Sun size={18}/>}<span className="theme-label">{dark?'Dark':'Light'}</span></button>}
