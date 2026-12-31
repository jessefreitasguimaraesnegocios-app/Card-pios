# Operação do cardápio

[Guia do proprietário no celular](GUIA.md) · [Super Admin](https://card-pios.vercel.app/super-admin) · [Painel da loja principal](https://card-pios.vercel.app/principal#admin)

## Site publicado

O [Cardápios](https://card-pios.vercel.app/) roda na Vercel. A API em `api/run.ts` usa PostgreSQL no Supabase (Clube Reserve, esquema privado `cardapios`). A conexão fica no segredo de produção `CARDAPIOS_DATABASE_URL` da Vercel, pelo pooler transacional com TLS. A autenticação continua no Firebase. A consulta ao histórico anterior, as prévias e a carga inicial local continuam usando Firestore.

Consulte [a saúde da API](https://card-pios.vercel.app/api/health). A versão funcional retorna `ok: true`, `storage: "supabase"` e `mode: "construction"`. Confira também o catálogo da loja principal. Se `settings.unavailable` for verdadeiro, o site está exibindo uma cópia para consulta. Em previews ou com `CARDAPIOS_MODE=catalog`, a API bloqueia pedidos.

## Desenvolvimento local

Use Node 24.12 ou superior com npm. Execute `npm install`, `npm test`, `npm run lint`, `npm run build` e `npm run dev`. Abra http://127.0.0.1:3000/principal. O servidor local usa SQLite e não sincroniza alterações com o site publicado.

## Dados e acesso

Na primeira execução local, o servidor copia as configurações, categorias e itens públicos do Firestore. É preciso conexão nessa etapa. As alterações locais posteriores ficam no arquivo local .private/restaurants.db. Mantenha a pasta privada e com backup consistente, fora do controle de versão. Não use várias instâncias, armazenamento efêmero ou hospedagem apenas de arquivos estáticos. O código atual carrega o histórico da loja em memória a cada consulta. Antes de aumentar o volume, normalize e pagine pedidos.

O login continua pelo Firebase Auth. Autorize o domínio no Firebase e use uma conta Google verificada. A conta administrativa inicial do projeto é a responsável pela loja principal e, por padrão, Super Admin. Defina PLATFORM_ADMIN no servidor para separar as funções. Cadastre os outros administradores antigos novamente em Equipe. O histórico Firebase dos últimos 80 pedidos fica disponível para leitura na loja principal conforme as permissões originais. Os relatórios consideram só os novos pagamentos. Confira pedidos e cobranças antigas no sistema anterior antes da migração. As regras remotas do Firebase não foram alteradas.

Em Gerenciar → Mais, use Super Admin para criar a loja com endereço curto e e-mail do proprietário. Acesse /nome-da-loja, configure a marca, modalidades, horários, endereço e imagens e cadastre categorias e produtos. As novas lojas começam com configurações de exemplo e sem produtos. O proprietário pode cadastrar gerente e atendimento. O gerente vê custos, estoque e caixa. Atendimento recebe comandas e opera o preparo.

## Atendimento

Gere os códigos em QR Code por mesa, no endereço público definitivo. O número da mesa identifica o atendimento e pode ser editado pelo visitante. Não comprova presença. Confira os pedidos presenciais antes de preparar. Em outro dispositivo, 127.0.0.1 aponta para o próprio dispositivo. Use o site HTTPS publicado para uso real.

O navegador conserva a sacola por loja e mesa. Fidelidade vale no mesmo navegador por loja a cada sexto pedido pago. Limpar os dados do navegador reinicia essa identificação. O combo é aplicado ao pedido que inclui comida e bebida. Happy hour usa o horário de Brasília. Apenas o maior benefício se aplica. A divisão é um cálculo para acerto entre clientes, com uma cobrança única.

Cadastre custo e saldo disponível por item. O estoque é reservado ao enviar o pedido e devolvido quando cancelado ou expirado. Pedidos presenciais devem ser confirmados no caixa ou cancelados pela equipe. O resultado é uma estimativa antes de taxas e custos não cadastrados. Ative som e impressão numa única estação depois de carregar os pedidos. A impressão abre o diálogo do navegador e depende das permissões e da impressora configurada.

## InfinitePay

### Recebimento por restaurante

1. Habilite o Checkout Integrado na conta InfinitePay do restaurante.
2. Na loja, acesse **Mais → Recebimentos**, informe a InfiniteTag com ou sem o sinal de dólar e clique em **Salvar Pagamentos**. Confira o recebedor antes de confirmar. Somente o proprietário ou Super Admin pode trocar a tag. Para desativar pagamentos online, limpe o campo e salve.
3. A Vercel já tem APP_URL configurada como https://card-pios.vercel.app. Se o domínio mudar, atualize a origem HTTPS e publique novamente. Cada loja precisa apenas da tag. O indicador online verifica o formato e a configuração local. Ele não comprova titularidade nem habilitação da conta.

O servidor calcula o total em centavos e guarda a tag no pedido antes de criar o link. O [checkout da InfinitePay](https://www.infinitepay.io/checkout-documentacao) recebe a tag da loja, sem chave de API e sem opções avançadas. As vendas vão para a conta da tag informada. Mudanças de tag afetam apenas os próximos pedidos.

O retorno em /LOJA?checkout=return e o webhook em /api/store/LOJA/webhook acionam a confirmação no servidor via /payment_check. Somente um pagamento confirmado com o valor original correto libera o pedido online. Se o link não for gerado ou houver dúvida sobre o pagamento, consulte a conta antes de repetir.

O estoque fica reservado por 30 minutos, com liberação na próxima consulta. O link pode continuar ativo e permitir mais de um pagamento. Confira pagamentos tardios e adicionais em **Comandas e impressão** e concilie com a InfinitePay. Estornos são manuais.

### Mensalidade da plataforma

Crie o [plano recorrente](https://ajuda.infinitepay.io/pt-BR/articles/9232324-como-automatizar-cobrancas-com-o-planos-e-recorrencias) na conta da plataforma. Confira valor e periodicidade e preencha PLATFORM_PLAN_URL com o link hospedado. Confira cada recebimento no provedor e registre loja, referência única, valor e validade no Super Admin. A situação financeira é independente da suspensão manual. Não há ativação por simples retorno de um link.

Antes de liberar vendas, valide login, domínio HTTPS, InfiniteTag por estabelecimento, checkout, retorno, webhook, plano e impressão no ambiente final. Testes locais usam respostas simuladas e banco em memória.

## Administração da plataforma

Em **Novo restaurante**, o sistema sugere um endereço a partir do nome. Confira o endereço e o e-mail Google do proprietário. A loja nasce fechada e sem produtos. Copie o link administrativo da loja e entregue ao proprietário pelo canal combinado.

Em cada restaurante, abra **Plano e teste grátis**. Cadastre nome, valor mensal previsto, data final de teste, link do plano da plataforma e permissões para alterar promoções e equipe. O valor mensal previsto soma as lojas habilitadas em dia. O valor recebido vem dos ciclos efetivamente conferidos. A área Uso de recursos mostra o volume aproximado dos registros e links para consultar métricas oficiais dos provedores.

O link inicia a assinatura no provedor. O Super Admin ainda precisa conferir o crédito e registrar referência, valor e validade. O sistema calcula teste, atraso e vigência. A pausa de novos pedidos por atraso é opcional e desativada por padrão. Quando marcada, só afeta lojas com vencimento passado, exceto a principal. A renovação válida remove essa restrição, respeitando suspensão manual e horário.

## Verificação antes de publicar

Execute npm test, npm run lint e npm run build. Teste em tela pequena o guia, o recebimento presencial, a impressão, o acesso da cozinha e o download do PDF. Use respostas simuladas para o checkout. Não use pedidos reais para a demonstração.

## Teste de ponta a ponta no celular

Execute `npm run test:mobile` com Node 24 e Chrome instalado. O teste abre sessões de navegador isoladas, simula as identidades, cria um restaurante em memória e exercita o cadastro, pedido presencial, preparo, caixa, entrega e confirmação online simulada com recusa e repetição do aviso. As requisições de negócio usam a lógica do servidor em memória. Não usa as contas reais, o Firestore publicado nem a InfinitePay. Para acompanhar pedidos em operação, mantenha a tela Pedidos visível. Ela consulta o servidor a cada seis segundos após cada resposta bem-sucedida. Outras telas usam os intervalos normais.

## Teste do cliente no celular

Com Chrome instalado, execute `npm run test:customer`. O teste lê o PNG do painel, abre a mesa em outro navegador simulado e verifica pagamento, preparo, recarga e entrega. Usa banco em memória e InfinitePay simulada. Não valida câmera física nem liquidação real.

Execute `npm run test:team` para validar um pedido misto com sessões móveis independentes, chamado, entrega e bloqueios por função. Mantenha o painel aberto em primeiro plano para receber atualizações automáticas.
