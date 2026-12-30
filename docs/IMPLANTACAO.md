# SF Semijoias · estabilidade e implantação

**Situação em 28/12/2026 — não liberar para vendas reais.** Revisão local sobre 07ad213e. Sem push, alteração remota, compra, e-mail real ou cobrança. A versão publicada ainda contém as configurações anteriores. O pacote é cumulativo e inclui o histórico da revisão desde 336160c. A etiqueta restauracao-sf-336160c recupera código, não dados.

## Principais resultados

- Login administrativo pelo e-mail cadastrado. Foram removidos os apelidos que exigiam distribuir os e-mails no JavaScript. A recuperação usa uma sessão em memória, sem renovação automática. O servidor valida o usuário antes da gravação. Links antigos e novos, expiração, parâmetro isolado, troca e saída global foram exercitados com respostas simuladas. Testar o provedor e as sessões em outros aparelhos antes da liberação.
- A tela usa Web Locks e um identificador persistido por resumo do usuário, ação e conteúdo. A requisição pendente reutiliza a chave mesmo após recarga. Uma ação já confirmada é reutilizada por cinco segundos e depois exige confirmação para outra igual. O banco compara a ação e o conteúdo. Apagar o armazenamento local, usar outro dispositivo ou alterar o conteúdo pode gerar uma nova intenção. Verificar o histórico antes de repetir.
- Venda, recebimento, compra e caixa manual passam pelo registro transacional de operações. O cadastro de produtos verifica código ou nome com variação sob bloqueio no banco, sem excluir duplicatas antigas. Cancelamento presencial mantém conferência do valor e devolução única de estoque.
- prepare_checkout cria pedido e itens juntos e restringe a execução ao backend. A mesma chave de comprador retorna o pedido existente. Uma falha depois do envio ao Mercado Pago exige conferência, sem disparar outra preferência automaticamente. Comparar pedidos com preference_state em processing ou review com o painel do provedor pela referência do pedido. Se houver pagamento, confirmar valor, moeda, conta e situação antes de qualquer correção. Uma parada abrupta pode deixar processing. Não liberar repetição sem verificar a situação externa.
- O estoque online é conferido novamente na aprovação, sem reserva antecipada. Falta de saldo após o pagamento exige revisão. Estorno online não repõe fisicamente a peça. O código rejeita pagamentos reais. Não basta configurar credenciais reais.
- A revisão local passou pela definição das políticas do catálogo, proprietários de pedidos, administradores, perfis, tabelas financeiras, Storage, funções de venda e pagamento e pelas duas Edge Functions. A listagem de product-images fica restrita à administração. O acesso por URL pública às fotos continua. Os nomes dos novos objetos usam identificadores aleatórios. Não usar esse bucket para documentos particulares. Administradores continuam com permissões amplas em tabelas operacionais. A idempotência do painel não se aplica a SQL manual ou a clientes antigos chamando rotinas diretamente.
- A varredura do build antigo identificou e-mails de login. O novo build passou na busca de endereços pessoais dos provedores verificados, chaves privadas, tokens reconhecíveis, mapas de código e arquivos de ambiente. O SDK contém o prefixo de chave como texto. A chave publicável do Supabase é própria do cliente e exige RLS. A varredura não certifica repositório histórico, outros formatos de segredo, conteúdo de imagens ou a publicação atual. Tratar o pacote Git como privado.

## Procedimento local reproduzível

Em clone com histórico de 336160c e sem alterações locais, coloque o pacote fora da pasta pública. Use outra branch para conferir. Requer Git, Node 24, npm e Chrome.

```sh
git bundle verify SF-estabilidade.bundle
git fetch ./SF-estabilidade.bundle refs/heads/revisao-sf:refs/heads/sf-validacao
git switch sf-validacao
npm ci
node scripts/homologacao.mjs prepare
node scripts/homologacao.mjs serve
```

prepare roda TypeScript, regressão, banco em memória, Chrome e build desconectado. Falhas impedem a troca da versão local. serve abre um servidor somente em 127.0.0.1:5190. A vitrine desconectada não contém cadastros reais. Os testes do painel usam uma compilação separada com dados sintéticos e HTTP interceptado. Não publicar .test-auth, .test-preview, .sf-releases, o pacote Git ou a pasta de trabalho. Não executar o build padrão para prévia conectada sem substituir os valores de .env.production.

Para voltar à versão local anterior, parar o servidor, executar `node scripts/homologacao.mjs rollback` e iniciar serve novamente. É preciso ter duas versões preparadas. O script confere o resumo dos arquivos antes de trocar a referência. Não altera PostgreSQL, funções ou Cloudflare.

Ensaio adicional no Windows, a partir da pasta do clone, com diretório irmão lab dedicado. O teste cria um PostgreSQL descartável em loopback, com senha aleatória e dados sintéticos. Não usa o banco configurado no frontend.

```sh
npm install --prefix ../lab --ignore-scripts --no-audit --no-fund @embedded-postgres/windows-x64@17.12.0-beta.19 pg@8.23.1
node tests/concurrent.mjs
```

## Evidências e limites

O PostgreSQL 17.12 usou quatro conexões independentes. Com a mesma solicitação, obteve um pedido, um item e uma compra. Quatro vendas disputando o saldo produziram uma venda, estoque zero e dois registros no caixa, incluindo a compra. Quatro cadastros concorrentes criaram uma peça. Um item inválido reverteu o pedido. Compararam-se os dados das 13 tabelas públicas da base sintética antes e depois do rollback e da aplicação da última migração. Algumas tabelas estavam vazias. Isso não garante compatibilidade com dados de produção ou divergências do esquema real.

O Chrome percorreu Visão geral, Produtos & estoque, Nova venda, A receber, Reposição, Financeiro, Clientes, Pedidos online e Minha loja em 360 e 390 px. Não houve transbordamento horizontal da página. Foram exercitados cadastro com foto, importação com prévia, duplicidade, zoom, login, recuperação e interrupção de upload. Tabelas podem exigir rolagem interna. A verificação de navegação não mede conforto, legibilidade ou todas as operações por toque. Falta validação em Android físico pela proprietária. Os logs anexos distinguem simulação e PostgreSQL independente.

## Backup antes de qualquer mudança

1. Combinar janela sem gravações. Anotar commit, versão Cloudflare, funções, migrações aplicadas, políticas, configuração Auth, modelos de e-mail e DNS. Guardar segredos em cofre. Não incluir cópias no Git. Usar unidade criptografada.
2. Em homologação autorizada, disponibilizar pg_dump e pg_restore compatíveis, psql, PGSERVICE de leitura e pgpass. A conexão de homologação deve retornar a referência esperada em current_setting('app.sf_stage_ref',true). Conferir host e projeto independentemente. Definir SF_STAGE_REF, SF_STORAGE_URL e SF_BACKUP_KEY apenas na sessão segura. Executar `node scripts/capture.mjs DESTINO_NOVO`. O script recusa a referência de produção conhecida. Gera dump, confere o catálogo do arquivo e baixa as fotos. A pasta temporária de origem também deve ser protegida. Não foi executado contra serviço externo.
3. Para exportações já obtidas, organizar banco e fotos sob a mesma origem. Executar `node scripts/backup.mjs backup ORIGEM COPIA_NOVA` e `node scripts/backup.mjs restore COPIA_NOVA DESTINO_NOVO`. A rotina confere SHA-256, recusa destino existente e exige as duas pastas com conteúdo. O teste detectou corrupção e recusou sobrescrita.
4. Restaurar em projeto vazio seguindo o guia oficial do Supabase para papéis, dados e esquemas gerenciados. O dump isolado não garante restauração de Auth, configurações, segredos ou objetos. Restaurar o bucket com os caminhos originais, comparar contagens, hashes, vendas, parcelas, estoque, permissões e logins. Para produção, a exportação requer autorização separada e ferramentas oficiais. Não remover a trava da rotina de homologação.

## Checklist de implantação por responsável

| Etapa | Execução autônoma local | Intervenção ou autorização externa |
|---|---|---|
| Git | Verificar pacote, restaurar em branch separada e testar | Autorizar eventual envio. Preservar main até aceitação |
| Supabase | Ensaiar migrações em base sintética e validar permissões locais | Disponibilizar projeto isolado sem custo, conferir plano, credenciais de teste, Site URL, redirects, e-mail, MFA, Security Advisor e Storage |
| Banco | Comparar registros, conferir rollback, ensaiar concorrência | Autorizar captura protegida e validar cópia anonimizada da base real. Conferir histórico antes de aplicar somente as migrações ausentes |
| Cloudflare Pages | Preparar artefato e ensaiar reversão local | Autorizar prévia separada, apontar variáveis apenas para homologação, manter checkout desligado. Registrar o identificador da publicação estável |
| Registro.br | Preparar sequência de DNS | Proprietário precisa controlar o domínio, confirmar titularidade e autorizar DNS. Preservar MX, TXT, SPF, DKIM e demais registros. Não trocar servidores sem copiar a zona |
| Mercado Pago | Simular assinatura, falhas, duplicidade e estornos | Fornecer contas e credenciais de teste no cofre, cadastrar webhook de teste e homologar. Não ativar modo real |
| Operação | Repetir testes e comparar relatórios | Proprietária testa no celular e confirma condições comerciais e política de trocas. Publicação exige nova autorização |

## Ordem de implantação e retorno externo

1. Em projeto de teste, conferir a lista de migrações e o esquema efetivo. Não reaplicar scripts históricos de provisionamento de administradores sobre uma base existente. Aplicar em transação a migração pendente de confiabilidade somente se a base equivalente a 07ad213e estiver presente. Executar comparações de contagens e totais antes do commit. Em divergência, ROLLBACK. Não usar reset.
2. Implantar funções apenas em homologação. Conferir que sf_internal não está exposto, testar acesso com visitante, duas clientes, administrador e serviço. Revisar URLs de recuperação e realizar entrega real de e-mail de teste. Validar bloqueio do checkout no navegador e nas funções.
3. Preparar prévia Cloudflare isolada com o endereço e chave publicável de homologação. Não enviar o diretório do repositório. Servir somente o build aprovado. Testar retorno de pagamento, imagens, rotas e celular. Não promover prévia conectada a banco de teste para produção.
4. Somente com aceite, autorização e cópia restaurável, aplicar a sequência compatível de banco, funções e frontend. Na falha, interromper novas gravações, desativar checkout e restaurar a implantação estável no Cloudflare e as funções compatíveis. Se a migração já foi confirmada, preservar os novos registros e aplicar correção revisada. Não apagar colunas ou restaurar sobre vendas novas. Conferir pagamentos pendentes antes de reabrir.
5. Para o domínio, associar primeiro em Custom domains do Pages, configurar os registros indicados no provedor autorizado, aguardar HTTPS e atualizar Auth e origens permitidas antes de redirecionar a URL antiga.

O procedimento automático desta entrega é local. A publicação, reversão remota, restauração integral de Supabase e validações dos provedores não foram executadas. O sistema permanece sem homologação comercial.
