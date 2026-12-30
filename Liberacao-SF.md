# SF Semijoias — liberação e reversão

O checkout comercial está travado. Nenhuma migração ou publicação foi executada na produção. O pacote SF-Oficial-Bloqueado.zip é o único ZIP público preparado para a loja oficial. Não publicar o bundle, o backup ou a chave.

## Resultados conferidos

- DNS público com ignacio.ns.cloudflare.com e selah.ns.cloudflare.com. Cloudflare confirma domínio ativo. O projeto sf-semijoias ainda não possui domínio personalizado. HTTPS do domínio raiz depende da vinculação.
- Prévia HTTPS verificada com arquivos idênticos e noindex. Funções de homologação create-checkout v31 e mercadopago-webhook v13. Requisições sem credenciais recusadas. Duas contas comuns visualizaram zero liquidações e a administrativa visualizou uma. As 14 tabelas públicas têm RLS. A proteção contra senhas vazadas continua sinalizada. Não foi contratado serviço pago.
- Cliente confirmou recuperação por e-mail na homologação. A conta usada não é administradora. Não usar a mesma senha em produção.
- Oito suítes passaram. A prévia local de 390 px com o botão habilitado só para o ensaio gerou duas Orders. As URLs foram abertas em navegador isolado. Os cenários de aprovação parcelada e recusa retornaram HTTP 200 nos webhooks. A cliente simulada pagou R$ 109,64 em duas parcelas, dos quais R$ 9,64 eram encargos do comprador. Venda bruta de R$ 100,00 e líquido de R$ 95,02. O primeiro cálculo duplicou o custo do financiamento. A correção compensou a transferência e o lançamento de ajuste foi preservado. Estorno parcial de R$ 20 com HTTP 201. O webhook atualizou a tarifa para R$ 3,98, o caixa e o repasse para R$ 76,02 e o resultado para R$ 41,02 após custo histórico de R$ 35. A previsão usa a data fornecida pelo provedor. Não equivale à confirmação de depósito bancário. Impostos e despesas não cadastrados ficam fora do resultado. Um estorno integral já havia sido validado em outra Order.
- Custo médio, última compra e custo histórico conferidos. Cancelamento de balcão reincorpora pelo custo original. Reembolso online não repõe a peça sem confirmação física. Aprovação sem estoque gera revisão e recebimento pendente, sem venda ou baixa negativa. Não despachar, conferir e resolver no provedor. Apenas uma transação aprovada por Order é conciliada automaticamente. Tratar divergências e falhas de consulta antes de liberar expedição.
- Produção em leitura com cinco versões de migração até 20261112140500. Seis produtos e seis fotos, três vendas, três clientes e dois usuários. Cópia das 13 tabelas públicas com IDs de usuários e fotos restaurada em PostgreSQL local e diretório separado. Ensaio das dez migrações e da adaptação de Orders, rollback e reaplicação sem divergência nos dados anteriores. Auth e Storage simulados no ensaio de estrutura. Nenhum dado oficial foi enviado à homologação.

## Antes da autorização

1. Guardar o arquivo SF-Backup-Dados-Fotos.zip.aes separado da chave local work/backup-oficial-local.key. Não enviar a chave ou publicar arquivos. SHA-256 do arquivo cifrado `4A8DC6AC7F816E21F59D4B249A23E91810F6833BE1B1531D9C832E4C7D89A718`. Para abrir em destino privado novo, usar `node scripts/protect-backup.mjs open caminho.aes destino.zip caminho.key`. Extrair e executar `node scripts/backup.mjs restore pasta-extraida destino-novo`. A restauração confere o manifesto. Este arquivo não contém senhas, sessões ou identidades completas do Auth.
2. Obter um ponto de recuperação integral em [Backups do Supabase](https://supabase.com/dashboard/project/lydxjkgnlvqmezjhzxhl/database/backups) ou preparar a [conexão PostgreSQL oficial](https://supabase.com/dashboard/project/lydxjkgnlvqmezjhzxhl?showConnect=true) em sessão privada com pgpass, certificado raiz confiável e PGHOST. Não enviar credenciais pelo chat. Com pg_dump e pg_restore compatíveis, executar scripts/backup-official.ps1 com -PrivateDirectory e -KeyDirectory em pastas privadas distintas. O script não foi executado contra o servidor, apenas validado sintaticamente. Ele gera dump do banco com Auth, metadados e histórico, não exporta senhas de papéis globais nem os arquivos binários do Storage. Restaurar o dump em instância descartável compatível e conferir Auth e dados antes de intervir. Repetir a cópia das fotos com scripts/official-files.mjs a partir de inventário atualizado. [Orientações do Supabase](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).
3. No [Mercado Pago](https://www.mercadopago.com.br/developers/panel/app/5698282314328677), conferir titular comercial e tarifas. Não usar o vendedor ou tokens de teste.

## Após autorização para implantar com pagamentos desligados

1. Conferir novamente a referência lydxjkgnlvqmezjhzxhl, congelar gravações, registrar versão anterior do Pages, funções, DNS e URLs atuais. Atualizar backups, conferir contagens, manter checkout_enabled=false. Se o histórico ou esquema divergir do ensaio, interromper e reconciliar.
2. Aplicar em ordem apenas as dez migrações do diretório supabase/migrations posteriores a 20261112140500, de 20261229011602 até 20261229232852, registrando versões. Executar scripts/production-orders-after-approval.sql em transação única depois delas. Nunca executar reset, seed, scripts de homologação ou carga do snapshot. Conferir os registros e RLS. O Advisor da base antiga apontou view e permissões de função com privilégios elevados, além de senhas vazadas. Revalidar os três primeiros após as migrações e conferir o último em [Security Advisor](https://supabase.com/dashboard/project/lydxjkgnlvqmezjhzxhl/advisors/security).
3. Implantar as duas Edge Functions do bundle no projeto oficial com autenticação própria. A criação verifica sessão do Supabase e vendedor. O webhook público exige assinatura, timestamp, aplicação, vendedor e nova consulta ao provedor. Não exigir JWT do Mercado Pago no gateway. Definir os valores abaixo em [Edge Functions → Secrets](https://supabase.com/dashboard/project/lydxjkgnlvqmezjhzxhl/functions/secrets).

| Nome | Valor |
|---|---|
| MP_MODE | production |
| LIVE_MP_APPLICATION_ID | 5698282314328677 |
| LIVE_MP_COLLECTOR_ID | User ID do vendedor comercial titular do Access Token |
| LIVE_MERCADOPAGO_ACCESS_TOKEN | Access Token de produção da aplicação principal |
| LIVE_MERCADOPAGO_WEBHOOK_SECRET | Assinatura secreta do webhook de produção |
| LIVE_PAYMENTS_ENABLED | false |

4. Em Webhooks da aplicação principal, ambiente de produção, evento Order, salvar exatamente `https://lydxjkgnlvqmezjhzxhl.supabase.co/functions/v1/mercadopago-webhook`. Copiar a assinatura para o segredo acima. Não divulgar nem usar prefixo VITE_ nesses valores. A loja não precisa do Client Secret nem da Public Key do Mercado Pago.
5. Publicar SF-Oficial-Bloqueado.zip somente em sf-semijoias. Em [Custom domains](https://dash.cloudflare.com/eb4a7bf09ac229cee446a6340c81b6e5/pages/view/sf-semijoias/domains) escolher Set up a custom domain e informar sfsemijoias.app.br. Aguardar certificado válido e resposta HTTPS. Não alterar os servidores do Registro.br. [Procedimento do Pages](https://developers.cloudflare.com/pages/configuration/custom-domains/).
6. Em [Auth → URL Configuration](https://supabase.com/dashboard/project/lydxjkgnlvqmezjhzxhl/auth/url-configuration), salvar Site URL e Redirect URLs com `https://sfsemijoias.app.br/`. Manter temporariamente o endereço oficial anterior durante a transição dos links já enviados. Não cadastrar homologação, localhost ou curingas. Conferir templates de e-mail e validar o envio a usuários externos com SMTP autorizado. Os retornos da Order vão para a raiz com ?resultado=sucesso, ?resultado=pendente ou ?resultado=falha. Apenas o webhook confirma pagamento.
7. Conferir loja, painel, imagens, login, recuperação de senha, isolamento, totais, logs e rejeição de checkout sem autorização. Verificar que não há segredo nos arquivos servidos. Validar vendedor real por consulta autenticada somente de leitura. Não criar pagamento real.

## Liberação financeira separada

Somente após nova autorização, revisar e liberar approvedForRealCharges na função create-checkout, gerar versão do frontend com VITE_CHECKOUT_ENABLED=true em build controlado e alterar LIVE_PAYMENTS_ENABLED para true e checkout_enabled no banco por último. O script build-locked.mjs sempre produz a versão desativada. Validar uma compra controlada apenas com autorização específica. Não alterar a main sem autorização expressa.

## Reversão

Desligar LIVE_PAYMENTS_ENABLED e checkout_enabled. Preservar o webhook para pedidos em trânsito. Reverter o Pages para o deployment anterior verificado, restaurar URLs e DNS anteriores se necessário. Antes de commit da migração, usar rollback. Após commit, preservar novas vendas e histórico e usar migração corretiva. Em desastre, restaurar a cópia integral e fotos em destino separado, conferir usuários, permissões, saldos, pedidos e pagamentos posteriores ao backup e só então autorizar a troca. Não sobrescrever a base com dados antigos.
