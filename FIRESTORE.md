# Migração do Cardápios

O servidor da Vercel usa o banco indicado em firebase-applet-config.json. O desenvolvimento local continua usando SQLite. O caminho cardapios_v1/{production,preview} é privado e deve permanecer bloqueado para clientes. O Admin SDK usa credenciais padrão do Google ou CARDAPIOS_FIREBASE_ADMIN (JSON de conta de serviço, somente no servidor). Use identidade restrita ao banco correto. Nunca use VITE_ para credenciais administrativas.

## Corte de produção

1. Confirme que a Vercel liberou a leitura de card-pios-dados. Interrompa escritas no sistema antigo, incluindo URLs alternativas e webhooks. Confira pagamentos pendentes. Baixe production/restaurants.db para .private/production-backup.db e preserve uma segunda cópia privada. Compare tamanho e ETag da origem antes e depois. Não use restaurants.db de desenvolvimento.
2. Execute `node --experimental-strip-types migrate.ts .private/production-backup.db check`. Confirme integridade, quantidades e SHA-256. Confira as regras implantadas e a identidade do servidor antes de transferir dados.
3. Com a credencial administrativa no ambiente privado, execute `node --experimental-strip-types migrate.ts .private/production-backup.db production SHA256` substituindo SHA256 pelo valor conferido. O lote cria lojas, índices únicos de pagamentos e ciclos e um marcador. A releitura deve confirmar todos os documentos. Se houver divergência, mantenha a manutenção e investigue. Não apague o destino.
4. Publique a versão nova. Confira /api/health, catálogo, administração, saldos e pedidos antes de liberar escritas. Só então desconecte o Blob do projeto card-pios e remova o token dos ambientes relacionados. Preserve o backup. Não altere club-reservas. Após novas escritas no Firestore não retorne ao SQLite antigo sem reconciliar os dados.

O primeiro formato guarda um JSON por loja. Monitore o crescimento dos pedidos e separe o histórico antes de alcançar 1.000.000 de bytes por loja. A importação recusa mais de 490 documentos. Conflitos falham sem repetir cobranças. A interface ainda consulta periodicamente a API, com intervalos maiores quando o resultado não muda.

## Versão de construção

O site publicado usa cardapios_v1/construction, com a carga local autorizada. Não usa o marcador production. A produção da Vercel usa OIDC e o pool cardapios-prod, com acesso limitado ao banco do Cardápios. Não configurar chaves de serviço na Vercel. Previews e CARDAPIOS_MODE=catalog mostram o catálogo público sem aceitar pedidos. Antes do corte definitivo, reconcilie as mudanças de construction, confira a origem e altere os dois destinos de construction em api/run.ts para production. Não apague nem substitua os dados de construção.
