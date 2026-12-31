import {supabase} from './supabase'
import {useEffect,useState} from 'react'
export function Pages({page,size,total,go,resize}:{page:number,size:number,total:number,go:(p:number)=>void,resize:(n:number)=>void}){
 const pages=Math.max(1,Math.ceil(total/size)),start=Math.max(1,Math.min(page-2,pages-4))
 return <div className="sf-pages"><span aria-live="polite">{total} {total===1?'resultado':'resultados'}</span>
 <label>Por página <select value={size} onChange={e=>resize(Number(e.target.value))}>{[25,50,100].map(n=><option key={n}>{n}</option>)}</select></label>
 {pages>1&&<nav aria-label="Paginação"><button type="button" disabled={page<=1} onClick={()=>go(page-1)}>Anterior</button>
 {Array.from({length:Math.min(5,pages)},(_,i)=>start+i).map(p=><button type="button" key={p} aria-current={p===page?'page':undefined} onClick={()=>go(p)}>{p}</button>)}
 <button type="button" disabled={page>=pages} onClick={()=>go(page+1)}>Próxima</button></nav>}</div>
}
export function useRows<T>(items:T[],label:string,filter:(x:T)=>string,describe:(x:T)=>string,entity?:string,revision?:unknown){
 const [q,Q]=useState(''),[group,G]=useState(''),[n,N]=useState(25),[p,P]=useState(1)
 const norm=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
 const [remote,R]=useState<{items:T[],total:number}|null>(null),[failed,E]=useState(false),[retry,A]=useState(0)
 useEffect(()=>{
  if(!entity||!supabase){R(null);return}
  const c=new AbortController()
  R(null);E(false)
  const timer=setTimeout(async()=>{
   try{
    const {data,error}=await supabase!.rpc('sf_admin_page',{entity,q,facet:group,pg:p,qty:n}).abortSignal(c.signal)
    if(c.signal.aborted)return
    if(error||!Array.isArray(data?.items))throw Error()
    const last=Math.ceil(data.total/n)||1
    if(p>last)P(last);else R(data)
   }catch{if(!c.signal.aborted)E(true)}
  },q?250:0)
  return()=>{clearTimeout(timer);c.abort()}
 },[entity,revision,q,group,p,n,retry])
 const server=!!(entity&&supabase)
 const list=server?[]:items.filter(x=>(!group||filter(x)===group)&&(!q||norm(describe(x)).includes(norm(q))))
 const total=server?(remote?.total??0):list.length,page=Math.min(p,Math.ceil(total/n)||1)
 return {rows:server?(remote?.items||[]):list.slice((page-1)*n,page*n),controls:<div className="sf-filter">
 <input type="search" aria-label={'Pesquisar '+label} placeholder={'Pesquisar '+label} value={q} onChange={e=>{Q(e.target.value);P(1)}}/>
 <select aria-label={'Filtrar '+label} value={group} onChange={e=>{G(e.target.value);P(1)}}><option value="">Todos</option>{[...new Set(items.map(filter))].filter(Boolean).map(s=><option key={s}>{s}</option>)}</select>
 {server&&!remote&&(failed?<button type="button" onClick={()=>A(retry+1)}>Falha ao consultar. Tentar novamente</button>:<span>Buscando…</span>)}<Pages page={page} size={n} total={total} go={P} resize={v=>{N(v);P(1)}}/></div>}
}
