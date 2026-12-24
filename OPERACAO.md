# Operação do cardápio

## Site publicado em 24/12/2026

O [Cardápios](https://card-pios.vercel.app/) roda na Vercel. A API em `api/run.ts` usa o Firestore na área de construção. A carga inicial tinha 14 produtos, 5 categorias e nenhum pedido. Consulte [a migração](FIRESTORE.md) antes de trocar o banco.

Consulte [a saúde da API](https://card-pios.vercel.app/api/health). A versão funcional retorna `ok: true`, `storage: "firestore"` e `mode: "construction"`. Confira também o catálogo da loja principal. Se `settings.unavailable` for verdadeiro, o site está exibindo uma cópia para consulta. Em previews ou com `CARDAPIOS_MODE=catalog`, a API bloqueia pedidos.

## Desenvolvimento local

Use Node 24.12 ou superior com npm. Execute `npm install`, `npm test`, `npm run lint`, `npm run build` e `npm run dev`. Abra http://127.0.0.1:3000/principal. O servidor local usa SQLite e não sincroniza alterações com o site publicado.

## Dados e acesso

Na primeira execução local, o servidor copia as configurações, categorias e itens públicos do Firestore. É preciso conexão nessa etapa. As alterações locais posteriores ficam no arquivo local .private/restaurants.db. Mantenha a pasta privada e com backup consistente, fora do controle de versão. Não use várias instâncias, armazenamento efêmero ou hospedagem apenas de arquivos estáticos. O código atual carrega o histórico da loja em memória a cada consulta. Antes de aumentar o volume, normalize e pagine pedidos.

O login continua pelo Firebase Auth. Autorize o domínio no Firebase e use uma conta Google verificada. A conta administrativa inicial do projeto é a responsável pela loja principal e, por padrão, Super Admin. Defina PLATFORM_ADMIN no servidor para separar as funções. Cadastre os outros administradores antigos novamente em Equipe. O histórico Firebase dos últimos 80 pedidos fica disponível para leitura na loja principal conforme as permissões originais. Os relatórios consideram só os novos pagamentos. Confira pedidos e cobranças antigas no sistema anterior antes da migração. As regras remotas do Firebase não foram alteradas.

Em Admin & KDS, use Super Admin para criar a loja com endereço curto e e-mail do proprietário. Acesse /nome-da-loja, configure a marca, modalidades, horários, endereço e imagens e cadastre categorias e produtos. As novas lojas começam com configurações de exemplo e sem produtos. O proprietário pode cadastrar gerente e atendimento. O gerente vê custos, estoque e caixa. Atendimento recebe comandas e opera o preparo.

## Atendimento

Gere os códigos em QR Code por mesa, no endereço público definitivo. O número da mesa identifica o atendimento e pode ser editado pelo visitante. Não comprova presença. Confira os pedidos presenciais antes de preparar. Em outro dispositivo, 127.0.0.1 aponta para o próprio dispositivo. Use o site HTTPS publicado para uso real.

O navegador conserva a sacola por loja e mesa. Fidelidade vale no mesmo navegador por loja a cada sexto pedido pago. Limpar os dados do navegador reinicia essa identificação. O combo é aplicado ao pedido que inclui comida e bebida. Happy hour usa o horário de Brasília. Apenas o maior benefício se aplica. A divisão é um cálculo para acerto entre clientes, com uma cobrança única.

Cadastre custo e saldo disponível por item. O estoque é reservado ao enviar o pedido e devolvido quando cancelado ou expirado. Pedidos presenciais devem ser confirmados no caixa ou cancelados pela equipe. O resultado é uma estimativa antes de taxas e custos não cadastrados. Ative som e impressão numa única estação depois de carregar os pedidos. A impressão abre o diálogo do navegador e depende das permissões e da impressora configurada.

## InfinitePay

**Situação verificada em 24/12/2026.** O checkout existe em `operations.ts` e `payment.ts`. A loja principal retornou `settings.online=false`. A InfiniteTag estava vazia e a Vercel não tinha a chave nem `APP_URL` em Production. A alteração de banco não ativa o checkout.

1. No painel da loja principal, cadastre a InfiniteTag da conta que receberá as vendas.
2. Na Vercel, configure `APP_URL=https://card-pios.vercel.app` em Production. Use a origem HTTPS, sem caminho ou parâmetros.
3. Cadastre a chave da mesma conta como segredo de servidor em `INFINITEPAY_KEY_PRINCIPAL`. Para a loja principal, o código aceita também `INFINITEPAY_API_KEY` como alternativa. A variável opcional `INFINITEPAY_TAG_PRINCIPAL`, sem o sinal de dólar, bloqueia a chave se a tag divergir. Para outra loja, substitua PRINCIPAL pelo identificador em maiúsculas com hífens convertidos em sublinhados.
4. Faça novo deploy e consulte `POST /api/store/principal/catalog` com corpo JSON vazio `{}`. O campo `settings.online=true` indica configuração presente. Ainda é necessário validar o retorno, o webhook e a confirmação no servidor. Nenhuma cobrança real foi efetuada nesta verificação.

A [documentação da InfinitePay](https://www.infinitepay.io/checkout-documentacao) exige chave para as opções usadas pelo site, incluindo pagamento único, validade do link e exigência de endereço. Mantenha a chave fora do navegador, do Git e dos logs. Evite trocar credenciais com cobranças pendentes.

O [checkout](https://www.infinitepay.io/checkout-documentacao) usa /api/store/LOJA/webhook e redireciona para /LOJA?checkout=return. O servidor confere o pagamento antes de liberar a cozinha. Se a geração do link ficar inconclusiva, confira a conta antes de repetir. As reservas online expiram após 30 minutos e são liberadas na próxima consulta. Pagamentos tardios ficam sinalizados nas comandas para conferência e eventual estorno manual.

Crie o [plano recorrente](https://ajuda.infinitepay.io/pt-BR/articles/9232324-como-automatizar-cobrancas-com-o-planos-e-recorrencias) na conta da plataforma. Confira valor e periodicidade e preencha PLATFORM_PLAN_URL com o link hospedado. Confira cada recebimento no provedor e registre loja, referência única, valor e validade no Super Admin. A situação financeira é independente da suspensão manual. Não há ativação por simples retorno de um link.

Antes de liberar vendas, valide login, domínio HTTPS, credenciais por estabelecimento, checkout, retorno, webhook, plano e impressão no ambiente final. Testes locais usam respostas simuladas e banco em memória.
