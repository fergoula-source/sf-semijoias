import {chromium} from 'playwright'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 const context=await browser.newContext()
 await context.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<html></html>'}))
 await context.addInitScript({content:stripTypeScriptTypes(readFileSync('src/retry.ts','utf8')).replace('export async function operationKey','globalThis.operationKey=async function')})
 const pages=await Promise.all([context.newPage(),context.newPage()])
 await Promise.all(pages.map(p=>p.goto('http://127.0.0.1/')))
 const key=p=>p.evaluate(async()=> (await operationKey('user','sale',{notes:'Teste privado'})).key)
 const keys=await Promise.all(pages.map(key))
 assert.equal(keys[0],keys[1])
 await pages[0].reload()
 assert.equal(await key(pages[0]),keys[0])
 assert.ok(!await pages[0].evaluate(()=>JSON.stringify(localStorage).includes('Teste privado')))
 console.log('OK mesma chave em duas abas e após recarga, sem texto do pedido no armazenamento')
}finally{await browser.close()}
