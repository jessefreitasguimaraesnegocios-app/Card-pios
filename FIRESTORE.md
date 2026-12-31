# Banco ativo no Supabase

A versão 85ddaee copiou a área construction do Firestore para o esquema cardapios do Clube Reserve. Foram conferidos 1 restaurante, 14 itens e 2 pedidos, sem registros nos índices de pagamento e ciclos. A tabela imports registra a transferência. O arquivo cardapios.sql é para provisionamento inicial e não deve ser executado novamente. O importador não faz sincronização.

A permissão de inserir em cardapios.imports foi retirada de cardapios_api. Preserve o Firestore para conferência. Não volte a implantar versões antigas nem restaure o Blob sobre o banco atual. Reconcilie alterações posteriores por identificador antes de qualquer recuperação. Consulte OPERACAO.md.

## Registro histórico do Firestore (procedimentos desativados)
# Migração do Cardápios

## Estado em 24/12/2026

A aplicação usa o banco indicado em `firebase-applet-config.json`. O catálogo e os pedidos do site publicado usam `cardapios_v1/construction`. A importação da cópia local foi conferida com 14 itens, 5 categorias e nenhum pedido. O destino `cardapios_v1/production` ficou reservado para o corte definitivo.

A Vercel bloqueou a leitura do arquivo original com HTTP 403. O código publicado não consulta o Blob. A conexão antiga e o arquivo continuam preservados para recuperação. O histórico original ainda não foi reconciliado.

A API usa OIDC com o pool `cardapios-prod` e acesso ao banco do Cardápios. As prévias consultam apenas o catálogo público. O desenvolvimento local usa SQLite. Consulte [Operação](OPERACAO.md) para verificar o ambiente e o checkout.

## Corte definitivo

Antes de iniciar, pause também as gravações na área de construção e exporte uma cópia dela. Compare os registros das duas origens por identificador. Concilie pedidos, estoque, pagamentos e ciclos sem sobrescrever alterações recentes. O importador não combina bancos automaticamente.

1. Confirme que a Vercel liberou a leitura de card-pios-dados. Interrompa escritas no sistema antigo, incluindo URLs alternativas e webhooks. Confira pagamentos pendentes. Baixe production/restaurants.db para .private/production-backup.db e preserve uma segunda cópia privada. Compare tamanho e ETag da origem antes e depois. Não use restaurants.db de desenvolvimento.
2. Execute `node --experimental-strip-types migrate.ts .private/production-backup.db check`. Confirme integridade, quantidades e SHA-256. Confira as regras implantadas e a identidade do servidor antes de transferir dados.
3. Com a credencial administrativa no ambiente privado, execute `node --experimental-strip-types migrate.ts .private/production-backup.db production SHA256` substituindo SHA256 pelo valor conferido. O lote cria lojas, índices únicos de pagamentos e ciclos e um marcador. A releitura deve confirmar todos os documentos. Se houver divergência, mantenha a manutenção e investigue. Não apague o destino.
4. Após reconciliar e validar os dados, troque os dois destinos de construction para production em api/run.ts, atualize o modo informado pela rota de saúde e publique a versão nova. Confira /api/health, catálogo, administração, saldos e pedidos antes de liberar escritas. Só então desconecte o Blob do projeto card-pios e remova o token dos ambientes relacionados. Preserve o backup. Não altere club-reservas. Após novas escritas no Firestore não retorne ao SQLite antigo sem reconciliar os dados.

O primeiro formato guarda um JSON por loja. Monitore o crescimento dos pedidos e separe o histórico antes de alcançar 1.000.000 de bytes por loja. A importação recusa mais de 490 documentos. Conflitos falham sem repetir cobranças. A interface ainda consulta periodicamente a API, com intervalos maiores quando o resultado não muda.

## Dados do painel móvel

As configurações de horário, pausa, preparo e conclusão do guia, os planos, as receitas e os saldos ficam no documento da loja. Campos novos são opcionais para as lojas existentes. A importação de produtos grava um lote inteiro por loja. A criação e o cancelamento de pedidos atualizam insumos junto com o pedido. A loja usa o mesmo controle de concorrência do checkout.

O rascunho do guia é local por usuário e loja. Fotos e logotipos selecionados são reduzidos pelo navegador e incorporados no documento. Acompanhe o tamanho no Super Admin. Prefira links de imagem para catálogos grandes. Não há retorno ao Blob. A estimativa de tamanho não mede leituras nem custos da Vercel ou do Firebase.
