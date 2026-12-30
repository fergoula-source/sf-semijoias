import {transfer} from '../scripts/backup.mjs'
import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const root=await mkdtemp(join(tmpdir(),'sf-snapshot-'))
const src=join(root,'origem'),bak=join(root,'copia'),out=join(root,'restaurada')
await mkdir(join(src,'banco'),{recursive:true})
await mkdir(join(src,'fotos','colecao'),{recursive:true})
const img=Buffer.from('R0lGODlhAQABAAAAACwAAAAAAQABAAA=','base64')
await writeFile(join(src,'banco','teste.sql'),'select 1;')
await writeFile(join(src,'fotos','colecao','peça.gif'),img)
assert.equal(await transfer('backup',src,bak),2)
assert.equal(await transfer('restore',bak,out),2)
assert.deepEqual(await readFile(join(out,'fotos','colecao','peça.gif')),img)
await assert.rejects(transfer('restore',bak,out),/EEXIST/)
await writeFile(join(bak,'dados','banco','teste.sql'),'alterado')
await assert.rejects(transfer('restore',bak,join(root,'falha')),/integridade/)
console.log('OK cópia e restauração local, caminhos, recusa de sobrescrita e detecção de alteração')
