# Security Specification & Invariants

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
