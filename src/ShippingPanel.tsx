import {useEffect,useState} from 'react'
import {brl} from './types'
import {ship} from './Freight'
import {supabase} from './supabase'
type Row=Record<string,any>
const fields=(r:Row,labels:Record<string,string>,set:(v:Row)=>void)=><div className="form-grid-2">{Object.entries(labels).map(([k,label])=>{
 const num=typeof r[k]==='number'
 return <label key={k}>{label}<input type={num?'number':'text'} inputMode={num?'decimal':undefined} min={num?0:undefined} step={num?'0.01':undefined} value={r[k]??''} onChange={e=>set({...r,[k]:num?Number(e.target.value):e.target.value})}/></label>
})}</div>
const size={g:0,l:0,w:0,h:0}
const dimensions={g:'Peso (g)',l:'Comprimento (cm)',w:'Largura (cm)',h:'Altura (cm)'}
const defaults={enabled:false,local:false,localZips:'',localCost:0,localPack:0,localDays:1,limit:0,cap:0,sender:{},boxes:[],rules:[],sizes:{}}
export default function ShippingPanel(){
 const [documents,D]=useState<Record<string,string>>({})
 const [data,set]=useState<Row>(),[jobs,J]=useState<Row[]>([]),[page,P]=useState(0),[busy,B]=useState(false),[note,N]=useState(''),[options,O]=useState<Row[]>([]),[key,K]=useState(''),[inputs,I]=useState<Record<string,string>>({}),[pdf,L]=useState('')
 const cfg:Row={...defaults,...data?.cfg},item=cfg.sizes[key]||size
 function change(values:Row){set({...data,cfg:{...cfg,...values}})}
 async function load(){J(await ship('list',{page}))}
 useEffect(()=>{void load().catch(()=>N('Não foi possível consultar os envios.'))},[page])
 useEffect(()=>{void ship('config').then(set).catch(()=>N('Confira a sessão administrativa.'))},[])
 async function search(q:string){
 const cats=await supabase!.from('categories').select('id,name').order('name')
 const items=await supabase!.from('products').select('id,name,variant').ilike('name','%'+q+'%').order('name').limit(35)
 O([...(cats.data||[]).map(c=>({id:'c'+c.id,name:'Categoria · '+c.name})),...(items.data||[]).map(p=>({id:'p'+p.id,name:p.name+' '+(p.variant||'')}))])
 }
 useEffect(()=>{void search('')},[])
 async function act(op:string,d:Row={}){
 if(busy)return
 const price=op==='send'?Number(inputs[d.id]):Number(d.price)
 if(op==='buy'&&!window.confirm('Comprar uma etiqueta por '+brl(price)+' usando o saldo da SuperFrete?'))return
 if(op==='save'&&cfg.local&&!(cfg.localCost>0)){N('Informe um custo local maior que zero.');return}
 if(op==='create'&&(!/^\d{44}$/.test(inputs[d.id]||'')||!/^([0-9]{11}|[0-9]{14})$/.test(documents[d.id]||''))){N('Confira a chave de 44 dígitos da NF-e e o CPF ou CNPJ do destinatário.');return}
 if(op==='create'&&!window.confirm('Conferiu produtos, embalagem, seguro e NF-e? Gerar etiqueta sem pagar?'))return
 if(op==='send'&&(!inputs[d.id]||!window.confirm('Registrar saída e custo real de '+brl(price)+'?')))return
 B(true);N('');L('')
 try{
 const r=await ship(op,op==='save'?{cfg,rev:data?.rev}:{id:d.id,invoice:inputs[d.id],recipient:op==='create'?documents[d.id]:undefined,price,confirmed:op==='buy'||op==='send'})
 if(op==='create'){D({});I({})}
 if(op==='save'){set({...data,...r});N('Configuração salva.')}
 else {if(r.waiting)N('Etiqueta em processamento. Aguarde e toque novamente em Imprimir.');if(r.link)L(r.link);await load()}
 }catch{N(op==='save'?'Confira endereço, token, medidas e limites. Atualize antes de tentar novamente.':'Confira documento, saldo e situação da etiqueta na SuperFrete. Em caso de dúvida, não repita a compra.');await load().catch(()=>{})}
 finally{B(false)}
 }
 const edit=(group:string,i:number,v?:Row)=>change({[group]:cfg[group].flatMap((b:Row,j:number)=>i===j?v?[v]:[]:[b])})
 const button=(title:string,op:string,d:Row)=><button className="btn btn-soft" disabled={busy} onClick={()=>act(op,d)}>{title}</button>
 return <div className="form-stack">
 <h2>Entregas e Fretes</h2>
 {data&&<details className="panel" style={{padding:16}}><summary>Configurar entregas · {data.sandbox?'Teste':'Produção'} · {data.connected?'Token cadastrado':'Sem token'}</summary>
 <fieldset className="form-stack" disabled={busy} style={{border:0,minWidth:0,padding:0}}>
 <h3>Origem</h3>
 {fields(cfg.sender,{name:'Nome completo',email:'E-mail de contato',postal_code:'CEP (8 números)',address:'Rua',number:'Número',district:'Bairro',complement:'Complemento'},sender=>change({sender}))}
 <small>Município e UF pelo CEP. {cfg.sender.city} {cfg.sender.state_abbr}</small>
 <label className="check-line"><input type="checkbox" checked={cfg.local} onChange={e=>change({local:e.target.checked})}/>Entrega no mesmo município</label>
 {cfg.local&&<><label>CEPs de entrega local<input placeholder="98005-150, 98010-000 a 98010-999" value={cfg.localZips||''} onChange={e=>change({localZips:e.target.value})}/></label><small>Separe os CEPs ou intervalos por vírgula. Em branco atende todo o município de origem. O custo local deve ser positivo. Para oferecer desconto, configure uma promoção com compra mínima e limite de subsídio.</small></>}
 {fields(cfg,{localCost:'Custo local (R$)',localPack:'Embalagem local (R$)',localDays:'Prazo útil (dias)'},change)}
 <label className="check-line"><input type="checkbox" checked={cfg.enabled} onChange={e=>change({enabled:e.target.checked})}/>Correios · PAC e Sedex</label>
 {fields(cfg,{limit:'Valor máximo segurado confirmado (R$)',cap:'Subsídio máximo por pedido (R$)'},change)}
 <small>O frete online inclui processamento. O subsídio cobre o menor valor entre o frete e o limite. Zero desativa o desconto.</small>
 <h3>Embalagens</h3>
 {cfg.boxes.map((b:Row,i:number)=><div key={i}>{fields(b,{name:'Nome',...dimensions,cost:'Custo da embalagem (R$)'},v=>edit('boxes',i,v))}<button className="btn btn-soft" onClick={()=>edit('boxes',i)}>Remover caixa</button></div>)}
 <button className="btn btn-outline" onClick={()=>change({boxes:[...cfg.boxes,{name:'Caixa',...size,cost:0}]})}>Adicionar caixa</button>
 <h3>Medidas por categoria ou peça</h3>
 <input placeholder="Buscar produto pelo nome" onChange={e=>{K('');void search(e.target.value)}}/>
 <select value={key} onChange={e=>K(e.target.value)}><option value="">Escolha categoria ou produto</option>{options.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
 {key&&<>{fields(item,dimensions,v=>change({sizes:{...cfg.sizes,[key]:v}}))}
 <small>A medida individual tem prioridade. Confira a aceitação do material e a cobertura do seguro, especialmente para semijoias.</small>
 <label className="check-line"><input type="checkbox" checked={!!item.allowed} onChange={e=>change({sizes:{...cfg.sizes,[key]:{...item,allowed:e.target.checked}}})}/>Transporte e seguro confirmados</label>
 <button className="btn btn-soft" onClick={()=>{const sizes={...cfg.sizes};delete sizes[key];change({sizes})}}>Remover ajuste</button></>}
 <h3>Frete grátis por região</h3>
 {cfg.rules.map((r:Row,i:number)=><div key={i}>{fields(r,{states:'UFs, ex. RS, SC, PR',minimum:'Compra mínima (R$)'},v=>edit('rules',i,v))}<button className="btn btn-soft" onClick={()=>edit('rules',i)}>Remover região</button></div>)}
 <button className="btn btn-outline" onClick={()=>change({rules:[...cfg.rules,{states:'',minimum:0}]})}>Adicionar região</button>
 <button className="btn btn-primary" onClick={()=>act('save')}>Salvar entregas</button></fieldset></details>}
 {note&&<p role="status">{note}</p>}{pdf&&<a className="btn btn-primary" href={pdf} target="_blank" rel="noreferrer">Abrir PDF para imprimir</a>}
 {!jobs.length&&<p>Nenhum envio nesta página.</p>}
 {jobs.map(d=><article className="panel form-stack" key={d.id} style={{padding:16,overflowWrap:'anywhere'}}>
 <strong>{d.buyer_name} · {d.id.slice(0,8)} · {d.state}</strong>
 <span>{d.spec.label} · {d.spec.full} · {d.spec.to.postal_code}</span>
 <small>Produtos {brl(d.subtotal)} · Frete cobrado {brl(d.shipping_amount)} · Cotação {brl(d.spec.cost)} · Embalagem {brl(d.spec.pack)} · Custo do envio {d.cost==null?'pendente':brl(d.cost)}</small>
 {d.spec.volumes&&<small>{d.spec.box} · {d.spec.volumes.weight} kg · {d.spec.volumes.length} × {d.spec.volumes.width} × {d.spec.volumes.height} cm · Valor declarado {brl(d.spec.insured)}</small>}
 {d.tracking&&<strong>Rastreio {d.tracking}</strong>}
 {d.state==='aguardando'&&<>{d.spec.service!=='local'&&<label>CPF ou CNPJ do destinatário<input autoComplete="off" inputMode="numeric" maxLength={14} placeholder="Somente números" value={documents[d.id]||''} onChange={e=>D({...documents,[d.id]:e.target.value.replace(/\D/g,'')})}/><small>Use o documento da nota. Enviado à SuperFrete somente para emissão.</small></label>}<input placeholder={d.spec.service==='local'?'Custo real da entrega (R$)':'Chave NF-e (44 números)'} inputMode="numeric" value={inputs[d.id]||''} onChange={e=>I({...inputs,[d.id]:e.target.value.replace(',','.')})}/>
 {d.spec.service==='local'?button('Registrar saída','send',d):button('Gerar etiqueta','create',d)}</>}
 {d.state==='pendente'&&button('Comprar por '+brl(d.price),'buy',d)}
 {['gerando','comprando'].includes(d.state)&&<small>Operação em conferência. Consulte a SuperFrete antes de prosseguir.</small>}
 {['etiqueta','enviado','entregue'].includes(d.state)&&d.remote&&button('Imprimir','print',d)}
 {d.remote&&d.state!=='pendente'&&button('Atualizar rastreio','sync',d)}
 {d.spec.service==='local'&&d.state==='enviado'&&button('Confirmar entrega','deliver',d)}
 {d.status!=='pago'&&<strong>Pedido {d.status}. Não despache.</strong>}
 </article>)}
 <div><button className="btn btn-soft" disabled={!page} onClick={()=>P(page-1)}>Anterior</button> {page+1} <button className="btn btn-soft" disabled={jobs.length<25} onClick={()=>P(page+1)}>Próxima</button></div>
 </div>
}
