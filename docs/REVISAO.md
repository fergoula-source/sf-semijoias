# SF Semijoias · relatório da revisão de 28/12/2026

**Decisão de publicação — manter a versão atual.** A nova revisão está pronta para homologação isolada. Permanecem riscos técnicos e validações comerciais. A branch local revisao-sf preserva os três commits anteriores, a base 336160c e a etiqueta restauracao-sf-336160c. Nenhuma alteração em produção, envio ao GitHub ou contratação nesta etapa.

## Alterações e testes

| Área | Resultado confirmado localmente | Limite da validação |
|---|---|---|
| Acesso | Recuperação por evento ou hash de uso único, conferência da sessão, senha e saída global. Chrome com SDK real e HTTP simulado aceitou o papel administrativo e recusou cliente. | Não houve envio real de e-mail ou sessão de provedor. |
| Segurança | View pública limitada à disponibilidade, funções administrativas com permissões do usuário, rotina privilegiada inicial em esquema interno, RLS e isolamento de pedidos testados. | O banco publicado continua com as permissões anteriores, inclusive exposição de estoque. Falta repetir o Advisor em homologação, revisar Storage e testar JWTs reais. |
| Fotografias | Chrome converteu entrada sintética de 2.400 × 1.800 em WebP com lado maior de 1.600 px. Zoom de 150% testado, controles até 300%. | A qualidade diminui em etapas visando 320 KiB, sem garantia desse tamanho. Testar câmera Android, cortes de rede e Storage real. |
| Produtos | Nome e variação ou código repetidos são recusados na interface. Cada variação tem saldo próprio. Preço anterior opcional aparece ao lado do valor efetivo. | A variação é uma ficha distinta. Não há agrupamento automático, promoção agendada nem garantia de unicidade entre importações simultâneas. |
| Excel | Chrome gerou e leu XLSX, rejeitou repetição e importou uma peça válida como inativa após prévia. Produtos, vendas, cobranças e caixa têm exportação. | Importação de novos produtos, sem atualização em massa de cadastros existentes ou fotografias. |
| Estoque e vendas | Compra, falta de estoque, ajuste justificado, fiado, parcelas, baixa parcial, reversão presencial, valor divergente e repetição testados. A mesma chave de compra não gerou duas entradas. | As chaves do painel duram enquanto a tela está aberta. Testar duas conexões PostgreSQL independentes e repetição após recarga. |
| Financeiro | Cenário de R$ 300 vendidos, R$ 135 recebidos e R$ 165 a receber. Após compra de R$ 70 e cancelamento com devolução de R$ 35, o caixa líquido ficou em R$ 30 e o saldo a receber em R$ 100. | Resultado por período é estimado. Revisar taxas, frete, devoluções parciais e despesas classificadas manualmente com a proprietária. |
| Checkout Pro | Preferência, preço do servidor, estoque, assinatura, modo de testes e bloqueio de modo real testados com chamadas simuladas. Banco rejeitou total divergente e processou repetições e estornos sem duplicar lançamentos. | Sem homologação no provedor. A criação do pedido, itens e preferência envolve etapas separadas. Falhas intermediárias e pagamentos adicionais exigem reconciliação. |
| Desempenho | Busca sem acento e ordenação em 42 páginas para 1.000 peças em 452 ms na execução local. Vitrine sem rolagem horizontal a 320, 360, 390, 768 e 1.366 px no Chrome. | Tempo de SQL local sem rede, mídia ou carga concorrente. O painel ainda carrega conjuntos administrativos em lotes. |
| Build | 2.193 módulos. JavaScript inicial de 577,32 kB ou 163,12 kB gzip, antes 974,27 kB ou 270,97 kB gzip. Gráfico e Excel sob demanda. | Redução de cerca de 41% em bytes iniciais, sem medição de velocidade de rede real. |

O teste de banco executou a sequência de migrações com papéis e estruturas mínimas de Auth e Storage no PGlite, omitindo a instalação da extensão pgcrypto. A restauração em outra instância conferiu quatro vendas e três peças em estoque. A suíte também recusou sobrescrita e detectou alteração de arquivo. Não houve cópia de dados reais.

## Como reproduzir

Em um clone com histórico da base 336160c e a árvore de trabalho limpa, importar para uma branch local nova. Os comandos abaixo não enviam alterações ao GitHub.

```sh
git bundle verify SF-revisao.bundle
git fetch ./SF-revisao.bundle refs/heads/revisao-sf:refs/heads/sf-homologacao refs/tags/restauracao-sf-336160c:refs/tags/restauracao-sf-336160c
git switch sf-homologacao
npm ci
npm test
npm run build
```

Usar Node 24 e Google Chrome instalado. As prévias de teste usam portas locais 5188 e 5189. Não servir .test-preview ou .test-auth em hospedagem pública. O build normal usa o ambiente de produção do projeto. Não abrir uma prévia conectada a ele. Configurar URL, chave publicável e checkout desligado para um projeto isolado. O SQL novo precisa acompanhar o frontend. Não executar push em main nem aplicar migrações no projeto publicado.

## Guia para a proprietária

1. **Recuperar acesso.** Solicite um e-mail, abra apenas o mais recente, escolha uma senha de pelo menos 12 caracteres e repita. Entre novamente depois de salvar. Descarte links usados.
2. **Cadastrar.** Em Produtos & estoque, toque em Novo produto. Tire a foto ou escolha na galeria. Preencha nome, custo, venda e saldo. Para cada tamanho ou cor, use uma ficha e um código diferente. Em promoção, informe o preço atual em venda e o antigo no campo de preço anterior. Para encerrar, volte ao valor normal e limpe o anterior.
3. **Importar.** Baixe Modelo Excel, mantenha os títulos e preencha de 1 a 1.000 linhas, até 2 MB. Use categorias já cadastradas. Informe zero para estoque ou custo quando realmente for zero. Confira a prévia e salve. Abra cada peça, inclua fotos e marque a exibição na loja.
4. **Controlar o estoque.** Use Repor para compras e indique se já pagou. Em Ajustar, informe a diferença com sinal e o motivo. Confira o histórico antes de repetir qualquer operação que tenha apresentado erro.
5. **Vender e cobrar.** Escolha peças e cliente, confira desconto e informe somente o que recebeu. Em A receber, registre o pagamento parcial ou total. Lembrar pelo WhatsApp abre uma mensagem. Confira o número e envie manualmente.
6. **Cancelar.** Use Cancelar venda presencial apenas depois de receber as peças e devolver o dinheiro. Confira o valor e informe o motivo. A confirmação registra a saída, cancela as parcelas e repõe estoque. Não repita o lançamento. Para venda online, valide primeiro o estorno no provedor e a devolução física.
7. **Fechar o dia.** Selecione as datas em Conferir resultados. Compare entradas com Pix, cartão e dinheiro. Verifique vendas com diferença e cobranças vencidas. Não some parcelas recebidas ao faturamento da venda original.

## Recuperação e segurança antes da publicação

Em projeto separado, configurar Site URL e Redirect URLs para a prévia HTTPS exata. Para ativar o fluxo por hash no modelo de recuperação, usar o link abaixo com a URL base terminada em barra. O fragmento é removido depois da validação.

```html
<a href="{{ .SiteURL }}#recovery_hash={{ .TokenHash }}">Criar nova senha</a>
```

Testar contas de cliente e administrador, expiração, reuso, saída de outras sessões e primeiro acesso. Conferir se o provedor de e-mail altera links. Manter sf_internal fora dos esquemas expostos. Revisar acesso anônimo e autenticado nas tabelas, funções, views e objetos do bucket. Conferir a proteção de senhas vazadas no plano disponível sem contratar outro. Validar logins simultâneos, permissões do service_role e políticas reais no Advisor. Nenhum alerta remoto foi marcado como resolvido.

## Cópias e restauração

1. Registrar a versão e suspender gravações durante a captura autorizada. Fazer a [exportação oficial do Supabase](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) de papéis, esquema e dados para uma pasta banco. Conferir cobertura de Auth, configurações e funções. Guardar segredos em cofre separado.
2. Baixar, em estação autorizada, o conteúdo do bucket product-images preservando caminhos para uma pasta fotos ao lado de banco. O banco não inclui os bytes das fotografias. Usar armazenamento criptografado e fora do Git.
3. Executar `node scripts/backup.mjs backup origem copia-nova`. O script copia os arquivos locais e confere hashes. Ensaiar `node scripts/backup.mjs restore copia-nova restauracao-nova`. O destino deve ser novo. O script não se conecta ao Supabase nem cifra os arquivos.
4. Importar as cópias apenas em projeto vazio de teste seguindo a ordem do guia oficial. Recriar o bucket e suas regras, reenviar os objetos, corrigir URLs absolutas só na cópia e conferir acesso, fotos, usuários, totais e saldos. Não restaurar sobre produção. O Git recupera somente o código.

## Infraestrutura e domínio

Sem confirmação do plano efetivo. Como referência, o [Supabase Free](https://supabase.com/pricing) informa 500 MB de banco, 1 GB de arquivos e 5 GB de saída mais 5 GB em cache. Três mil imagens de 320 KiB já ocupam cerca de 983 MB. Acompanhar Usage, Storage e Egress. O [Cloudflare Pages Free](https://developers.cloudflare.com/pages/platform/limits/) informa 500 builds mensais e 20 mil arquivos. Custos adicionais não autorizados.

Para [domínio próprio](https://developers.cloudflare.com/pages/configuration/custom-domains/), adicionar o endereço em Workers & Pages → projeto da loja → Custom domains. Preservar DNS de e-mail. Para subdomínio externo, configurar o CNAME indicado após associá-lo à loja. Aguardar HTTPS, atualizar URLs de recuperação, origens permitidas e retornos. Testar antes de redirecionar o endereço anterior. Revisar contatos e políticas de entrega, troca e privacidade com a proprietária.

# Checkout Pro em homologação

As funções desta revisão implementam preferências de pagamento e eventos de pagamento. Elas recusam o modo real. Não usar as instruções antigas para ativar produção.

1. Em um projeto isolado do Supabase, aplicar as migrações nesta ordem cronológica. Conferir a existência de apply_mp_payment e retirar sf_internal da lista de esquemas expostos. Conferir os grants do service_role em homologação.
2. Criar aplicação Checkout Pro e contas de teste em [Mercado Pago Developers](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/create-payment-preference). Usar vendedor e comprador de teste distintos. Conferir se a modalidade de teste da conta fornece token com prefixo TEST- e sandbox_init_point em sandbox.mercadopago.com.br. Se não fornecer, manter bloqueado e revalidar o fluxo de testes oficial.
3. Configurar nos segredos das funções MP_MODE=sandbox, MERCADOPAGO_ACCESS_TOKEN de teste, MERCADOPAGO_WEBHOOK_SECRET, MP_COLLECTOR_ID do vendedor de teste, PUBLIC_STORE_URL da prévia HTTPS e ALLOWED_ORIGINS com origens exatas separadas por vírgula. SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY pertencem ao backend. Nunca enviar os segredos ao Vite.
4. Implantar create-checkout e mercadopago-webhook apenas nesse projeto. Em [Webhooks](https://www.mercadopago.com.br/developers/pt/docs/your-integrations/notifications/webhooks), configurar eventos de pagamento e o destino HTTPS do projeto de teste em /functions/v1/mercadopago-webhook. O endpoint aceita notificações assinadas e consulta /v1/payments/{id}. O retorno da loja não autoriza baixa.
5. Apenas na prévia isolada, configurar VITE_CHECKOUT_ENABLED=true e habilitar checkout_enabled nas configurações de teste. A publicação atual deve continuar desligada. Validar cadastro e e-mail confirmado, retirada, frete, preço alterado, esgotamento, preferência repetida, pagamento recusado, aprovado, duplicado, estorno e contestação. Conferir pedido, caixa, estoque e conciliação. Desligar os dois controles após o ensaio.
6. Notificações de devolução registram a saída financeira. Confirmar o retorno físico da peça antes de ajustar estoque. Conferir manualmente pagamento adicional de outro ID, falha durante criação da preferência, falta de estoque após pagamento e casos de revisão. O estorno presencial registra o dinheiro já devolvido pela proprietária. Nenhuma rotina inicia um reembolso bancário.

O ambiente real exige mudança revisada nas travas do backend, validação da URL de pagamento no navegador e autorização de publicação. Não basta informar um token real.
