import {useState,type Dispatch,type SetStateAction} from 'react'
import {supabase} from './supabase'
import type {Settings} from './types'
export const homeImage=(path:string|undefined,original:string)=>path&&/^home\/[a-f0-9-]{36}\.webp$/.test(path)&&supabase?supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl:original
const slots=[['banner','Imagem principal','logo-hero.webp'],['story','Foto da loja','sinara-loja.webp'],['portrait','Retrato','sinara-retrato.webp']]
const fields=[['promo','Chamada principal','PARA QUEM NASCEU PARA BRILHAR'],['cta','Botão da coleção','Conhecer a coleção'],['link','Link da história','Nossa história'],['overline','Chamada da história','UM SONHO QUE VIROU PROPÓSITO'],['headline','Título da história','Muito além de acessórios.'],['highlight','Destaque','Uma história de amor pelo que faço.'],['contact','Botão de contato','Conversar com a Sinara']]
export function HomeEditor({draft,change,optimize,uploading}:{draft:Settings,change:Dispatch<SetStateAction<Settings>>,optimize:(f:File)=>Promise<File>,uploading:(b:boolean)=>void}){
 const [busy,setBusy]=useState(false),[msg,message]=useState(''),[preview,show]=useState(false)
 const h=draft.home||{}
 function update(k:string,v:string){change(old=>({...old,home:{...old.home,[k]:v}}))}
 async function upload(k:string,f:File){
  if(!supabase||busy)return
  setBusy(true);uploading(true);message('Preparando a foto…')
  try{
   const photo=await optimize(f),path='home/'+crypto.randomUUID()+'.webp'
   if(photo.type!=='image/webp')throw Error()
   const {error}=await supabase.storage.from('product-images').upload(path,photo,{contentType:'image/webp',upsert:false})
   if(error)throw error
   update(k,path);message('Foto pronta. Confira a prévia antes de publicar.')
  }catch{message('Não foi possível enviar. Use JPG, PNG ou WebP até 25 MB e confira sua conexão. A foto anterior foi mantida.')}
  finally{setBusy(false);uploading(false)}
 }
 async function restore(){
  if(!supabase||busy)return
  const {data,error}=await supabase.rpc('sf_previous_home')
  if(error||!data)return message(error?'Falha ao buscar a versão anterior.':'Ainda não há versão anterior.')
  change(old=>({...old,...data}));message('Versão anterior no formulário. Confira e publique para restaurar.')
 }
 const photo=(i:number)=>homeImage(h[slots[i][0]],import.meta.env.BASE_URL+'assets/'+slots[i][2])
 const txt=(i:number)=>h[fields[i][0]]||fields[i][2]
 return <section className="sf-editor"><h3>Página inicial</h3><p>Escolha uma foto para substituir. Remover recupera a imagem original. Use apenas imagens públicas.</p>
 {slots.map(([k,label],i)=><div className="sf-photo" key={k}><img src={photo(i)} alt={label}/><label>{label}<input disabled={busy} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void upload(k,f)}}/></label>{h[k]&&<button type="button" className="simple-link" disabled={busy} onClick={()=>update(k,'')}>Remover</button>}</div>)}
 {fields.map(([key,label,fallback])=><label key={key} className="field">{label}<input maxLength={90} value={h[key]||''} placeholder={fallback} onChange={e=>update(key,e.target.value)}/></label>)}
 <p role="status">{msg}</p><div className="sf-actions"><button type="button" className="btn btn-soft" disabled={busy} onClick={()=>show(true)}>Ver prévia</button><button className="btn btn-primary" disabled={busy}>Salvar e publicar</button><button type="button" className="simple-link" disabled={busy} onClick={restore}>Recuperar versão anterior</button></div>
 {preview&&<div className="modal-backdrop"><div role="dialog" aria-modal="true" className="modal sf-preview-home"><button className="btn btn-soft" type="button" onClick={()=>show(false)}>Fechar prévia</button>
 <section className="hero"><img src={photo(0)} alt="Banner"/><div className="eyebrow">{txt(0)}</div><h1>{draft.hero_title}</h1><p>{draft.hero_subtitle}</p><span className="btn btn-primary">{txt(1)}</span> {txt(2)}</section>
 <div className="about-copy"><img src={photo(1)} alt="Loja"/><img src={photo(2)} alt="Retrato"/><div className="eyebrow">{txt(3)}</div><h2>{txt(4)} <em>{txt(5)}</em></h2><p>{draft.about_text}</p><span className="btn btn-outline">{txt(6)}</span></div></div></div>}
 </section>
}
