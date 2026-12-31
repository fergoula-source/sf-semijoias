import {createClient} from '@supabase/supabase-js'
const url=import.meta.env.VITE_SUPABASE_URL || ''
const anon=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || ''
export const connected=Boolean(url&&anon&&url.startsWith('https://')&&!url.includes('SEU-PROJETO'))
const fragment=new URLSearchParams(location.hash.slice(1))
const query=new URLSearchParams(location.search)
const proof=fragment.get('recovery_hash')
const attempted=fragment.has('recovery_hash')||fragment.get('type')==='recovery'||query.has('admin-recovery')||[fragment,query].some(p=>p.has('error_code')||p.has('error_description'))
export const supabase=connected?createClient(url,anon,{auth:{...((/^\/admin\/?$/.test(location.pathname)||location.hash==='#gestao')?{storageKey:'sf-gestao-v1'}:{}),persistSession:!attempted,autoRefreshToken:!attempted,detectSessionInUrl:true}}):null
// Demonstração permitida somente no desenvolvimento local; nunca em hospedagem pública.
export const isDemo=!connected && import.meta.env.DEV && ['localhost','127.0.0.1'].includes(window.location.hostname)
export const checkoutConfigured=import.meta.env.VITE_CHECKOUT_ENABLED==='true'

export const recovery={
 token:'',
 invalid:false,
 ready:Promise.resolve(),
 async validate(){
  const token=this.token
  const session=(await supabase?.auth.getSession())?.data.session
  if(!supabase||!token||session?.access_token!==token)throw Error('Link inválido. Solicite outro e-mail.')
  const {data,error}=await supabase.auth.getUser(token)
  if(error||!data.user||data.user.id!==session.user.id||this.token!==token)
   throw Error('Sua sessão expirou. Solicite outro e-mail.')
 }
}
if(supabase){
 const incoming=fragment.get('type')==='recovery'?fragment.get('access_token'):null
 let finish:()=>void=()=>{}
 const notified=new Promise<void>(resolve=>{finish=resolve})
 supabase.auth.onAuthStateChange((event,session)=>{
  if(event==='PASSWORD_RECOVERY'&&session&&incoming===session.access_token){recovery.token=session.access_token;finish()}
  else if(session?.access_token!==recovery.token)recovery.token=''
 })
 recovery.ready=supabase.auth.initialize().then(async()=>{
  if(proof&&!incoming&&!fragment.has("access_token")){
   history.replaceState(history.state,'',location.pathname)
   try{
    const {data,error}=await supabase.auth.verifyOtp({type:'recovery',token_hash:proof})
    if(!error&&data.session)recovery.token=data.session.access_token
   }catch{recovery.token=''}
  }
  if(incoming&&attempted)await Promise.race([notified,new Promise(resolve=>setTimeout(resolve,3000))])
  recovery.invalid=attempted&&!recovery.token
  if(attempted)history.replaceState(history.state,'',location.pathname)
 })
}
