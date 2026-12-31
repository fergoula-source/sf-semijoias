import {build,preview} from 'vite'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const url='https://auth-test.invalid'
process.env.VITE_SUPABASE_URL=url
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='local-test'
const buildConfig={outDir:'.test-auth',emptyOutDir:true}
if(!process.env.REUSE_BUILD)await build({configLoader:'runner',build:buildConfig,logLevel:'error'})
const server=await preview({configLoader:'runner',build:buildConfig,preview:{host:'127.0.0.1',port:5189,strictPort:true}})
const browser=await chromium.launch({channel:'chrome',headless:true})
const page=await browser.newPage()
page.setDefaultTimeout(7500)
const base='http://127.0.0.1:5189/'
let admin=false,logout=false,changed=false
const user={id:crypto.randomUUID(),email:'teste@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{}}
const headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST,GET,PUT,OPTIONS','access-control-allow-headers':'*'}
await page.route('**/*',async route=>{
 const req=route.request(),u=req.url()
 if(u.startsWith(base))return route.continue()
 if(!u.startsWith(url))return route.abort()
 if(req.method()==='OPTIONS')return route.fulfill({headers,status:204})
 let json=[],status=200
 if(u.includes('/rpc/sf_catalog')||u.includes('/rpc/sf_admin_page'))json={items:[],total:0}
 if(u.includes('/storage/v1/'))return route.abort('internetdisconnected')
 if(u.includes('/admin_users')&&admin)json=[{user_id:user.id,must_change_password:false}]
 if(u.includes('/verify')||u.includes('/token?')){
  if(req.postDataJSON().token_hash==='used'){status=403;json={code:403,error_code:'otp_expired',msg:'expired'}}
  else json={access_token:crypto.randomUUID(),refresh_token:crypto.randomUUID(),expires_in:3600,token_type:'bearer',user}
 }
 if(u.includes('/auth/v1/user')){json=user;if(req.method()==='PUT')changed=true}
 if(u.includes('/logout'))logout=u.includes('scope=global')
 return route.fulfill({headers,json,status})
})
try{
 await page.goto(base+'#recovery_hash=used')
 await page.getByText(/Este link expirou/).first().waitFor()
 await page.goto(base+'?new=1#recovery_hash=one-time')
 const fields=page.locator('input[autocomplete=new-password]')
 await fields.first().waitFor()
 assert.equal(page.url(),base)
 const pass=crypto.randomUUID()
 await fields.first().fill(pass);await fields.nth(1).fill(pass)
 await page.getByText('Salvar nova senha',{exact:true}).click()
 await page.getByText(/Senha alterada/).first().waitFor()
 assert.ok(changed&&logout)
 for(const allowed of [false,true]){
  admin=allowed
  await page.goto(base+'?role='+allowed+'#gestao')
  await page.locator('input[autocomplete=username]').fill(user.email)
  await page.locator('input[autocomplete=current-password]').fill(pass)
  await page.getByText('Entrar com segurança',{exact:true}).click()
  await page.getByText(allowed?/Login efetuado/:/não tem permissão/).first().waitFor()
 }
 await page.getByText('Produtos & estoque',{exact:true}).first().click()
 await page.getByText('Novo produto',{exact:true}).click()
 const img=await page.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1])
 await page.locator('input[type=file][multiple]').setInputFiles({name:'teste.png',mimeType:'image/png',buffer:Buffer.from(img,'base64')})
 await page.getByText(/A foto não foi enviada/).first().waitFor()
 assert.equal(await page.locator('.photo-thumbs img').count(),0)
 assert.ok(await page.locator('input[type=file][multiple]').isEnabled())
 console.log('OK interrupção do upload, sem miniatura falsa e controle reabilitado')
 console.log('OK Chrome, cliente recusado no painel e login autorizado com papéis simulados')
 console.log('OK Chrome com SDK Supabase real e HTTP local simulado, link usado, troca e saída global')
}catch(e){console.error(e.message.slice(0,200),(await page.locator('body').innerText()).slice(-260));process.exitCode=1}
finally{await browser.close();server.httpServer.close()}
