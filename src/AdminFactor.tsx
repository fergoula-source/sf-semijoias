import {useState} from 'react'
import {supabase} from './supabase'
export async function requiredFactor(){
 if(!supabase)return ''
 const u=await supabase.auth.getUser()
 if(u.error)throw u.error
 const f=u.data.user.factors?.find(x=>x.status==='verified'&&x.factor_type==='totp')
 if(!f)return ''
 const a=await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
 if(a.error)throw a.error
 return a.data.currentLevel==='aal2'?'':f.id
}
export function AdminFactor({challenge='',exit}:{challenge?:string;exit:()=>void}){
 const [id,I]=useState(challenge),[qr,Q]=useState(''),[code,C]=useState(''),[busy,B]=useState(false),[message,M]=useState('')
 async function run(){
  if(!supabase||busy)return
  B(true);M('')
  try{
   const m=supabase.auth.mfa
   if(!id){
    const list=await m.listFactors()
    if(list.error)throw list.error
    if(list.data.totp.length){M('Seu autenticador está ativo. Guarde o acesso ao aplicativo.');return}
    const r=await m.enroll({factorType:'totp',friendlyName:'SF '+Date.now(),issuer:'SF Semijoias'})
    if(r.error)throw r.error
    I(r.data.id);Q(r.data.totp.qr_code);return
   }
   const v=await m.challengeAndVerify({factorId:id,code})
   if(v.error)throw v.error
   Q('');C('');location.replace('/admin')
  }catch{M('Não foi possível confirmar. Confira a hora do celular e use um código novo. Se perdeu o aparelho, solicite a recuperação ao titular do projeto.')}
  finally{B(false)}
 }
 return <section className="panel form-stack"><h3>Verificação em duas etapas</h3>
 {!id&&<p>Use um aplicativo autenticador. A proteção passa a valer após confirmar o primeiro código. Se perder o aparelho, o titular precisará verificar sua identidade no Supabase.</p>}
 {qr&&<><p>Leia este QR no aplicativo autenticador. Não compartilhe a imagem.</p><img src={qr} width="200" alt="Código de ativação privado"/></>}
 {id&&<label>Código do autenticador<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e=>C(e.target.value.replace(/\D/g,''))}/></label>}
 <button type="button" className="btn btn-primary" disabled={busy||!!id&&code.length!==6} onClick={run}>{id?'Confirmar código':'Configurar autenticador'}</button>
 <p role="status">{message}</p>{challenge&&<button type="button" onClick={exit}>Sair</button>}</section>
}
