# Checkout Pro em homologação

As funções desta revisão implementam preferências de pagamento e eventos de pagamento. Elas recusam o modo real. Não usar as instruções antigas para ativar produção.

1. Em um projeto isolado do Supabase, aplicar as migrações nesta ordem cronológica. Conferir a existência de apply_mp_payment e retirar sf_internal da lista de esquemas expostos. Conferir os grants do service_role em homologação.
2. Criar aplicação Checkout Pro e contas de teste em [Mercado Pago Developers](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/create-payment-preference). Usar vendedor e comprador de teste distintos. Conferir se a modalidade de teste da conta fornece token com prefixo TEST- e sandbox_init_point em sandbox.mercadopago.com.br. Se não fornecer, manter bloqueado e revalidar o fluxo de testes oficial.
3. Configurar nos segredos das funções MP_MODE=sandbox, MERCADOPAGO_ACCESS_TOKEN de teste, MERCADOPAGO_WEBHOOK_SECRET, MP_COLLECTOR_ID do vendedor de teste, PUBLIC_STORE_URL da prévia HTTPS e ALLOWED_ORIGINS com origens exatas separadas por vírgula. SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY pertencem ao backend. Nunca enviar os segredos ao Vite.
4. Implantar create-checkout e mercadopago-webhook apenas nesse projeto. Em [Webhooks](https://www.mercadopago.com.br/developers/pt/docs/your-integrations/notifications/webhooks), configurar eventos de pagamento e o destino HTTPS do projeto de teste em /functions/v1/mercadopago-webhook. O endpoint aceita notificações assinadas e consulta /v1/payments/{id}. O retorno da loja não autoriza baixa.
5. Apenas na prévia isolada, configurar VITE_CHECKOUT_ENABLED=true e habilitar checkout_enabled nas configurações de teste. A publicação atual deve continuar desligada. Validar cadastro e e-mail confirmado, retirada, frete, preço alterado, esgotamento, preferência repetida, pagamento recusado, aprovado, duplicado, estorno e contestação. Conferir pedido, caixa, estoque e conciliação. Desligar os dois controles após o ensaio.
6. Notificações de devolução registram a saída financeira. Confirmar o retorno físico da peça antes de ajustar estoque. Conferir manualmente pagamento adicional de outro ID, falha durante criação da preferência, falta de estoque após pagamento e casos de revisão. O estorno presencial registra o dinheiro já devolvido pela proprietária. Nenhuma rotina inicia um reembolso bancário.

O ambiente real exige mudança revisada nas travas do backend, validação da URL de pagamento no navegador e autorização de publicação. Não basta informar um token real.

