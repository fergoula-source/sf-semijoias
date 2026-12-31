import {build,preview} from 'vite'
import write from 'write-excel-file/node'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
process.env.VITE_SUPABASE_URL=''
process.env.VITE_SUPABASE_PUBLISHABLE_KEY=''
process.env.VITE_CHECKOUT_ENABLED='false'
const buildConfig={outDir:'.test-preview',emptyOutDir:true}
if(!process.env.REUSE_BUILD)await build({configLoader:'runner',build:buildConfig,logLevel:'error',plugins:[{name:'local-demo',enforce:'pre',transform(code,id){if(id.endsWith('/src/supabase.ts'))return code.replace('import.meta.env.DEV','true')}}]})
const server=await preview({configLoader:'runner',build:buildConfig,preview:{host:'127.0.0.1',port:5188,strictPort:true}})
const browser=await chromium.launch({channel:'chrome',headless:true})
const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.setDefaultTimeout(12000)
const base='http://127.0.0.1:5188/'
await page.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort())
const click=name=>page.getByText(name,{exact:true}).first().click()
try{
await page.goto(base+'admin')
await click('Abrir painel de demonstração')
for(const width of [360,390]){
 await page.setViewportSize({width,height:844})
 for(const title of ['Produtos & estoque','Nova venda','A receber','Reposição de estoque','Financeiro','Clientes','Pedidos online','Gerenciamento de dados','Minha loja','Visão geral']){
  await page.locator('.menu-toggle').click()
  await page.getByRole('button',{name:title,exact:true}).first().click()
  await page.waitForTimeout(220)
  const delta=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
  console.log('Tela',width,title,'excesso horizontal',delta)
  assert.ok(delta<=1,title+' '+width+' '+delta)
 }
}
await page.locator('.menu-toggle').click()
await click('Produtos & estoque')
await click('Novo produto')
const img=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=2400;c.height=1800;c.getContext('2d').fillRect(0,0,2400,1800);return c.toDataURL().split(',')[1]})
await page.locator('input[type=file][multiple]').setInputFiles({name:'foto.png',mimeType:'image/png',buffer:Buffer.from(img,'base64')})
const thumb=page.locator('.photo-thumbs img').first()
await thumb.waitFor()
assert.ok((await thumb.getAttribute('src')).startsWith('data:image/webp'))
assert.equal(await thumb.evaluate(i=>i.naturalWidth),1600)
await page.getByPlaceholder('Ex.: Brinco de pérola').fill('Teste celular')
await page.getByPlaceholder('Ex.: Dourado, aro 16').fill('Prata')
const nums=page.locator('form.form-stack input[type=number]')
await nums.nth(0).fill('10');await nums.nth(1).fill('20');await nums.nth(2).fill('3')
await click('Salvar produto')
await page.getByText('Teste celular',{exact:false}).first().waitFor()
console.log('OK cadastro celular, foto 2400x1800 para WebP de 1600 px')
const event=page.waitForEvent('download')
await click('Exportar Excel')
const file=await event
assert.match(file.suggestedFilename(),/xlsx$/)
await page.locator('input[accept=".xlsx"]').setInputFiles(await file.path().then(async path=>({name:'produtos.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:await (await import('node:fs/promises')).readFile(path)})))
await page.getByText(/mesma variação já cadastrado/).first().waitFor()
const xlsx=await write([['Nome','Codigo','Categoria','Custo','Venda','Estoque','EstoqueMinimo','Fornecedor','Variacao','PrecoOriginal','Descricao'],['Importação teste','X1',null,5,15,2,1,null,'Azul',20,'Teste']]).toBuffer()
await page.locator('input[accept=".xlsx"]').setInputFiles({name:'novos.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:xlsx})
await click('Salvar 1 produtos')
await page.getByText(/Produtos salvos como inativos/).first().waitFor()
console.log('OK importação válida após prévia, produto inativo')
console.log('OK Excel gerado, lido e duplicidade rejeitada')
await page.goto(base+'?vitrine=1')
await page.getByText('Teste celular Prata').first().click()
await page.locator('.product-details img').first().click()
await page.getByLabel('Aumentar zoom').click()
await page.getByText('150%').waitFor()
await page.getByLabel('Fechar imagem ampliada').click()
console.log('OK zoom 150%')
for(const width of [320,360,390,768,1366]){
 await page.setViewportSize({width,height:844})
 await page.goto(base+'?w='+width)
 await page.locator('.shop-card').first().waitFor()
 const delta=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
 assert.ok(delta<=1,'overflow '+width+' '+delta)
 console.log('OK vitrine',width)
}
assert.deepEqual(errors,[])
}catch(e){console.error(e.message.slice(0,350),errors,(await page.locator('body').innerText()).slice(-400));process.exitCode=1}
finally{await browser.close();server.httpServer.close()}
