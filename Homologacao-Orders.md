# SF Semijoias | Homologação Orders

Loja https://sf-semijoias-homologacao.pages.dev/ e painel https://sf-semijoias-homologacao.pages.dev/#gestao

Projeto Supabase SF-Semijoias-Homologacao, referência ofloqgmtyzukpxxdreuz. O endereço raiz HTTPS foi salvo como Site URL e redirecionamento exato. A implantação do Pages contém a faixa de testes, robots.txt, meta e cabeçalho noindex. É um site público. Use apenas dados de teste.

## O que já foi feito

- Migrações orders_average e orders_recovery aplicadas na homologação. As funções create-checkout e mercadopago-webhook estão ativas na versão 2. A versão atual substitui as instruções antigas sobre Preferences.
- POST /v1/orders com chave de idempotência do pedido local, validação de checkout_url e consulta da Order após webhook assinado. O retorno do navegador não comprova pagamento. A aplicação exige vendedor marcado test_user, comprador da loja com sf_test no app_metadata, aplicação e titular correspondentes e identificador ORDTST. O prefixo APP_USR não autoriza nem impede o uso.
- Se a resposta se perder, conferir o pedido existente. O webhook autenticado pode recuperar o vínculo pelo identificador local e valor. Sem notificação ou em caso de divergência, conferir no painel de teste do Mercado Pago antes de tentar outra compra. Não há repetição automática do POST em estado incerto.
- Confirmação, baixa, venda e financeiro usam transação no banco. Os estornos originados no Mercado Pago entram pelo valor acumulado, com lançamento somente da diferença. O site não dispara devoluções de dinheiro. Verificar retorno físico antes de ajustar estoque online. Se faltar saldo na confirmação, conferir manualmente o pedido e a disponibilidade.
- Na reposição, o custo médio resulta do valor das unidades em estoque mais o valor da compra, dividido pelo novo saldo. O último custo é mantido separadamente quando há histórico de compra. O custo registrado em vendas antigas é preservado. O cancelamento de balcão reincorpora pelo custo da venda. A sugestão divide a média projetada por um menos a margem em fração e arredonda para cima ao centavo. Não inclui taxas, impostos ou frete. Não altera o preço da peça. A migração conserva o custo inicial preexistente, sem reconstruir médias passadas.

## Intervenção do titular

1. No Mercado Pago Developers, abrir SF Semijoias, Checkout Pro com Orders, modo de teste. Usar o site de homologação. Em Webhooks, selecionar Orders e cadastrar https://ofloqgmtyzukpxxdreuz.supabase.co/functions/v1/mercadopago-webhook apenas em teste. Obter a assinatura secreta dessa configuração.
2. No Supabase de homologação, em Edge Functions → Secrets, cadastrar MERCADOPAGO_ACCESS_TOKEN do vendedor de teste, MERCADOPAGO_WEBHOOK_SECRET da notificação, MP_APPLICATION_ID da aplicação, MP_COLLECTOR_ID do vendedor de teste e MP_MODE com valor sandbox. Não usar token de produção. Não enviar os valores por mensagem. Não há necessidade de Public Key ou Client Secret do Mercado Pago para este fluxo.
3. Separar comprador de teste diferente do vendedor e conferir o e-mail da conta autenticada da loja. Para testar recuperação, usar uma caixa de e-mail acessível autorizada pelo Supabase. As contas fictícias não recebem mensagens.
4. Não alterar a trava stage_no_checkout nem checkout_enabled. O cadastro dos segredos sozinho não libera o checkout. A próxima etapa técnica é validar a identidade de teste e preparar uma execução controlada de sandbox com acesso restrito, mantendo o bloqueio de pagamentos reais. Não há mudança pendente de DNS ou Registro.br para esta prévia.

## Roteiro de validação

- No celular, confirmar faixa, navegar pela loja, ampliar fotos, recarregar a sacola e verificar ausência de cobrança. No painel, conferir que cliente comum não administra.
- Criar uma peça de teste com 3 unidades a R$ 35 e preço de R$ 100. Repor 3 a R$ 65. Conferir média R$ 50, última compra R$ 65 e sugestão R$ 83,34 para margem de 40%. Vender uma unidade, repor 5 a R$ 70 e cancelar a venda. Conferir média R$ 59,09, saldo 11 e preço R$ 100.
- Validar o link recebido por e-mail para administrador e cliente, troca de senha e rejeição do link reutilizado.
- Em sandbox controlado, testar aprovação, pendência, rejeição, interrupção após criação, repetição do webhook, estoque insuficiente, estorno parcial e total. Conferir extrato, saldo e conciliação. As respostas externas do Mercado Pago foram simuladas nos testes automatizados.
- A homologação permanece aberta. Bloquear publicação comercial até validar os fluxos externos, restauração completa em projeto descartável e alertas do Security Advisor, incluindo proteção contra senhas vazadas.

## Reversão

Manter checkout desligado. No projeto isolado do Pages, selecionar a versão anterior verificada em Deployments e conferir o destino Supabase antes de restaurar. Preservar as colunas novas e a precisão dos custos. Não remover dados nem reativar o processamento antigo de pagamentos. Para corrigir o banco, preservar backup e aplicar migração corretiva validada em cópia isolada. A reversão transacional das migrações foi testada localmente antes do commit. Não executar rollback destrutivo após novas vendas.

[Criação da Order](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/create-order) · [Notificações](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/notifications)
