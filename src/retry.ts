// Persist only an opaque digest and a request ID. Web Locks serializes tabs.
export async function operationKey(actor:string,action:string,payload:unknown){
 const bytes=new TextEncoder().encode(JSON.stringify([actor,action,payload]))
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
 const slot='sf-operation:'+hash
 if(!navigator.locks)throw Error('Atualize o navegador para registrar a operação com segurança.')
 return navigator.locks.request(slot,()=>{
  const previous=localStorage.getItem(slot)
  if(previous){
   const {key,done}=JSON.parse(previous)
   if(!done||Date.now()-done<5000)return {key,finish:()=>save(key)}
   if(!confirm('Já foi registrada uma operação igual. Confira o histórico. Deseja registrar outra?'))throw Error('Nenhuma nova operação registrada.')
  }
  function save(key:string){
   if(JSON.parse(localStorage.getItem(slot)||'{}').key===key)
    localStorage.setItem(slot,JSON.stringify({key,done:Date.now()}))
  }
  const key=crypto.randomUUID()
  localStorage.setItem(slot,JSON.stringify({key}))
  return {key,finish:()=>save(key)}
 })
}
