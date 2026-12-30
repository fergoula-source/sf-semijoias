import {build} from 'vite'
import {resolve,join} from 'node:path'
import {mkdirSync,readFileSync,writeFileSync,readdirSync,cpSync} from 'node:fs'
const url='https://lydxjkgnlvqmezjhzxhl.supabase.co'
const key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY
if(!key?.startsWith('sb_publishable_'))throw Error('Use a chave publicável do projeto oficial')
const r=await fetch(url+'/auth/v1/settings',{headers:{apikey:key},redirect:'error'})
if(!r.ok)throw Error('Verificação do destino falhou')
const out=resolve(process.argv[2])
mkdirSync(out)
const define=Object.fromEntries(Object.entries({VITE_SUPABASE_URL:url,VITE_SUPABASE_PUBLISHABLE_KEY:key,VITE_SUPABASE_ANON_KEY:'',VITE_CHECKOUT_ENABLED:'false'}).map(([k,v])=>['import.meta.env.'+k,JSON.stringify(v)]))
await build({configLoader:'runner',envDir:false,base:'/',publicDir:false,define,build:{outDir:out,emptyOutDir:false,sourcemap:false}})
cpSync('public/assets',join(out,'assets'),{recursive:true})
writeFileSync(join(out,'_headers'),"/*\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n  X-Content-Type-Options: nosniff\n  Cache-Control: no-cache\n  Content-Security-Policy: default-src 'self'; img-src 'self' data: blob: "+url+"; connect-src 'self' "+url+" wss://lydxjkgnlvqmezjhzxhl.supabase.co; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'\n")
const files=readdirSync(out,{recursive:true,withFileTypes:true}).filter(x=>x.isFile())
const all=files.map(x=>readFileSync(join(x.parentPath,x.name),'latin1')).join('')
if(!all.includes(url)||!all.includes(key)||/ofloqgmtyzukpxxdreuz|sf-semijoias-homologacao|sb_secret_[A-Za-z0-9_-]+|service_role|APP_USR-|@sf-teste|@gmail\.com|recovery_token/.test(all))throw Error('Revisar isolamento')
console.log('OK ambiente oficial, checkout desativado, arquivos',files.length)
