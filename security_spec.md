# Segurança do Cardápios

## API publicada e Firestore

A identidade federada da Vercel aceita somente o projeto card-pios da equipe configurada no ambiente de produção. A condição do papel `roles/datastore.user` limita o acesso ao banco do Cardápios, mas inclui todas as coleções desse banco. O servidor deve validar a loja, o usuário e a função em cada operação. Não configure uma chave administrativa permanente na Vercel.

Mantenha `cardapios_v1/**` bloqueado para clientes diretos. As regras do SDK cliente não restringem o acesso do servidor via IAM. O Firebase Auth identifica o usuário. A API controla permissões e mantém pagamentos, pedidos e ciclos privados. Confirme que visitantes não conseguem listar lojas ou consultar pedidos administrativos.

O checkout usa a InfiniteTag da loja sem chave de API. Aceite alterações da tag apenas pelo proprietário e pelo Super Admin. Ignore a tag enviada pelo comprador. Use a tag persistida no pedido para confirmar até cobranças anteriores à troca de conta. Confirme a transação e o valor no servidor antes de liberar o pedido. O redirecionamento do navegador não comprova pagamento. Veja [Operação](OPERACAO.md) e [Migração](FIRESTORE.md).

## Regras das coleções originais

Os casos abaixo descrevem o acesso direto pelo SDK cliente às coleções originais. Não se aplicam ao namespace privado da API.

## Data Invariants
1. Only verified administrators (`email_verified == true` matching the provisioned admin email or listed in `/admins/{uid}`) may modify `/restaurantSettings`, `/categories`, `/menuItems`, or read/update/delete `/orders`.
2. Guests and customers may read `/restaurantSettings`, `/categories`, and `/menuItems`, and may create `/orders/{orderId}` ONLY in `'pending'` status with `createdAt == request.time` and `updatedAt == request.time`.
3. Customer PII (`customerName`, `customerPhone`, `deliveryAddress`) in `/orders` is strictly isolated: `get` and `list` on `/orders` are restricted exclusively to verified admins.
4. All document IDs (`settingId`, `categoryId`, `itemId`, `orderId`, `adminId`) must match `^[a-zA-Z0-9_\\-]+$` and length `<= 128`.
5. Every string field has strict `.size()` caps, every bounded array has `.size() <= MAX` plus index-0 type verification, and hex colors match `^#[0-9a-fA-F]{6}$`.

## Dirty Dozen Adversarial Payloads
1. Unauthenticated write to `/restaurantSettings/default` -> PERMISSION_DENIED
2. Unverified-email admin spoof (`email_verified: false`) writing `/menuItems/item1` -> PERMISSION_DENIED
3. Shadow field injection (`isAdmin: true` or `extraField: 1`) on `/orders/ord1` -> PERMISSION_DENIED
4. Guest creating `/orders/ord1` with `status: 'paid'` -> PERMISSION_DENIED
5. Guest reading `/orders` list or `/orders/ord1` PII -> PERMISSION_DENIED
6. Resource exhaustion (`customerName` > 100 chars or `items` > 40) on `/orders/ord1` -> PERMISSION_DENIED
7. Oversized doc ID (`150` chars) on `/orders/{id}` -> PERMISSION_DENIED
8. Client-spoofed `createdAt` timestamp (`!= request.time`) on `/orders/ord1` -> PERMISSION_DENIED
9. Negative `priceCents` or `totalCents <= 0` -> PERMISSION_DENIED
10. Invalid hex color string (`javascript:alert(1)`) in `/restaurantSettings/default` -> PERMISSION_DENIED
11. Non-admin updating `/orders/ord1` status -> PERMISSION_DENIED
12. Non-admin creating `/admins/{uid}` -> PERMISSION_DENIED

## Operação móvel

O servidor valida a loja e a função antes de aceitar alterações de estoque, receitas, importação, categorias, abertura e pausa. A cozinha recebe somente os controles de pedidos e ajuda. O gerente não muda a InfiniteTag nem a equipe. Apenas o Super Admin altera planos e registra ciclos. Não use o retorno da assinatura para comprovar pagamento.

O bloqueio de pedidos vale no servidor, mesmo com uma sacola aberta. Pagamentos já iniciados continuam sendo conciliados. Fechar o restaurante não cancela comandas. Reservas expiradas e cancelamentos liberam os insumos da receita que valia na compra. O navegador mantém o rascunho do guia no aparelho. Use perfis de navegador separados em aparelhos compartilhados.

O acompanhamento individual (track) exige o identificador do pedido e o mesmo dispositivo da compra. O número da mesa não autentica o cliente. O retorno do checkout preserva a mesa e depende da confirmação no servidor.

Cozinha (cook) e bar (bar) só atualizam sua estação. Garçom (waiter) atende chamados e conclui entregas. O servidor exige pagamento registrado e todas as estações aplicáveis prontas para concluir, inclusive no perfil compartilhado (kitchen).
