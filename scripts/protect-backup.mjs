import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
const [mode,src,dest,keyFile]=process.argv.slice(2)
const data=readFileSync(src)
if(mode==='seal'){
 const key=randomBytes(32),iv=randomBytes(12)
 const enc=createCipheriv('aes-256-gcm',key,iv)
 const ciphertext=Buffer.concat([enc.update(data),enc.final()])
 writeFileSync(keyFile,key,{flag:'wx',mode:0o600})
 writeFileSync(dest,Buffer.concat([iv,enc.getAuthTag(),ciphertext]),{flag:'wx',mode:0o600})
}else if(mode==='open'){
 const dec=createDecipheriv('aes-256-gcm',readFileSync(keyFile),data.subarray(0,12))
 dec.setAuthTag(data.subarray(12,28))
 writeFileSync(dest,Buffer.concat([dec.update(data.subarray(28)),dec.final()]),{flag:'wx',mode:0o600})
}else throw Error('Use seal ou open, origem, destino e arquivo de chave fora do Git')
