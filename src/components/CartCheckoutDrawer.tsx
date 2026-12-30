import { useState } from 'react';
import { CheckCircle2, CreditCard, ExternalLink, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { CartItem, RestaurantSettings, ServiceType } from '../types/restaurant';
import { formatBRL } from '../utils/format';
import { api, table, benefits, shop, uuid } from '../lib/store';
import { quote } from '../pricing';
import { MenuItem } from '../types/restaurant';

interface CartCheckoutDrawerProps {
  items: MenuItem[];
  add: (item: MenuItem) => void;
  isOpen: boolean;
  onClose: () => void;
  settings: RestaurantSettings;
  cart: CartItem[];
  onUpdateQuantity: (itemId: string, delta: number, notes?: string) => void;
  onClearCart: () => void;
  onOrderCreated: (orderNsu: string, orderNumber: string) => void;
}

interface CheckoutResult {
  orderNsu: string;
  orderNumber: string;
  mode: 'live' | 'counter';
  checkoutUrl: string | null;
  totalCents: number;
  message?: string;
}

export function CartCheckoutDrawer({
  items,
  add,
  isOpen,
  onClose,
  settings,
  cart,
  onUpdateQuantity,
  onClearCart,
  onOrderCreated,
}: CartCheckoutDrawerProps) {
  const canDeliver = settings.enableDelivery && (settings.online || settings.payOnDelivery);
  const defaultService: ServiceType = settings.enableTableService && table ? 'table' : 'pickup';
  const [serviceType, setServiceType] = useState<ServiceType>(defaultService);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [tableNumber, setTableNumber] = useState(table);
  const [verified, applyCode] = useState('');
  const [code, coupon] = useState('');
  const [split, divide] = useState(1);
  const [payAtVenue, payHere] = useState(false);
  const counter =
    (!settings.online || payAtVenue) && (serviceType !== 'delivery' || !!settings.payOnDelivery);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [checkoutResult, setCheckoutResult] = useState<CheckoutResult | null>(null);

  if (!isOpen) return null;

  const subtotalCents = cart.reduce((sum, entry) => sum + entry.item.priceCents * entry.quantity, 0);
  const deliveryFeeCents = serviceType === 'delivery' ? settings.deliveryFeeCents || 0 : 0;
  const deal = quote(
    cart.map((c) => ({ ...c.item, quantity: c.quantity })),
    { ...benefits.offers, coupon: verified },
    code,
    benefits.visits,
  );
  const totalCents = deal.total + deliveryFeeCents;
  const suggestions = items
    .filter((i) => i.available && !cart.some((c) => c.item.id === i.id))
    .sort(
      (a, b) =>
        Number(b.kind === 'drink') - Number(a.kind === 'drink') || Number(b.featured) - Number(a.featured),
    )
    .slice(0, 3);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (code.trim() && verified !== code.trim().toUpperCase()) {
      setErrorMsg('Aplique ou retire o cupom.');
      return;
    }
    if (cart.length === 0) {
      setErrorMsg('Adicione pelo menos um item antes de finalizar.');
      return;
    }
    if (!customerName.trim()) {
      setErrorMsg('Informe seu nome para identificar o pedido.');
      return;
    }
    if (customerPhone.replace(/\D/g, '').length < 10) {
      setErrorMsg('Informe um telefone com DDD.');
      return;
    }
    if (serviceType === 'table' && !tableNumber.trim()) {
      setErrorMsg('Informe o número da mesa.');
      return;
    }
    if (serviceType === 'delivery' && !deliveryAddress.trim()) {
      setErrorMsg('Informe o endereço completo para entrega.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        customerName,
        customerPhone,
        tableNumber,
        serviceType,
        deliveryAddress,
        notes: orderNotes,
        code,
        totalCents,
        counter: counter && (serviceType !== 'delivery' || !!settings.payOnDelivery),
        lines: cart.map((c) => ({ itemId: c.item.id, quantity: c.quantity, notes: c.notes })),
      };
      const key = shop + '-attempt';
      const digest = crypto.subtle
        ? Array.from(
            new Uint8Array(
              await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(payload))),
            ),
          ).join('-')
        : JSON.stringify([payload.lines, serviceType, tableNumber, totalCents, counter]);
      let attempt = sessionStorage.getItem(key + 'id');
      if (!attempt || sessionStorage.getItem(key) !== digest) {
        attempt = uuid();
        sessionStorage.setItem(key, digest);
        sessionStorage.setItem(key + 'id', attempt);
      }
      if (settings.accepting === false) throw Error('Restaurante fechado para novos pedidos.');
      const apiData = await api('checkout', { ...payload, attempt });
      const { orderNsu, orderNumber, checkoutUrl, mode } = apiData;
      sessionStorage.removeItem(key);
      onOrderCreated(orderNsu, orderNumber);
      onClearCart();
      setCheckoutResult({
        orderNsu,
        orderNumber,
        mode,
        checkoutUrl,
        totalCents,
        message: apiData.message,
      });
    } catch (err) {
      if (String(err).includes('expirado')) sessionStorage.removeItem(shop + '-attempt');
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao processar pedido.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetAndClose = () => {
    if (checkoutResult) {
      setServiceType(defaultService);
      payHere(false);
      setTableNumber(table);
    }
    setCheckoutResult(null);
    coupon('');
    applyCode('');
    divide(1);
    setOrderNotes('');
    setErrorMsg('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Sacola e Checkout"
    >
      <div className="bg-white w-full max-w-lg h-full flex flex-col shadow-2xl border-l border-black/10">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-black/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5" style={{ color: settings.primaryColor }} />
            <h2 className="font-display text-xl font-semibold text-[#161816]">
              {checkoutResult
                ? `Pedido ${checkoutResult.orderNumber}`
                : serviceType === 'table' && tableNumber
                  ? 'Sacola · Mesa ' + tableNumber
                  : 'Sua Sacola'}
            </h2>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#5C5E5A] hover:bg-black/5 transition-colors"
            aria-label="Fechar sacola"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {checkoutResult ? (
            <div className="space-y-6">
              <div className="border border-black/10 rounded-xl p-6 bg-[#F7F6F2]">
                <div className="flex items-center gap-3 mb-3">
                  <CheckCircle2 className="w-6 h-6 text-[#16382C]" />
                  <div>
                    <p className="text-xs text-[#5C5E5A]">
                      {checkoutResult.mode === 'live'
                        ? 'Aguardando pagamento'
                        : serviceType === 'delivery'
                          ? 'Pagar na entrega'
                          : 'Pagar no estabelecimento'}
                    </p>
                    <h3 className="font-display text-2xl font-semibold text-[#161816]">
                      Senha {checkoutResult.orderNumber}
                    </h3>
                  </div>
                </div>
                <p className="text-sm text-[#4B4D49] leading-relaxed">
                  {checkoutResult.mode === 'live'
                    ? 'O preparo começa após a confirmação do pagamento.'
                    : 'Pedido recebido pela equipe.'}{' '}
                  Você pode acompanhar o status em tempo real em <strong>Meu pedido</strong>.
                </p>
                <div className="mt-4 pt-4 border-t border-black/10 flex items-center justify-between text-sm">
                  <span className="text-[#5C5E5A]">Total a pagar</span>
                  <span className="font-mono-num font-semibold text-base text-[#161816]">
                    {formatBRL(checkoutResult.totalCents)}
                  </span>
                </div>
              </div>

              {checkoutResult.mode === 'live' && checkoutResult.checkoutUrl ? (
                <div className="border border-black/10 rounded-xl p-6 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#161816]">
                    <CreditCard className="w-4 h-4" />
                    <span>Checkout Oficial InfinitePay</span>
                  </div>
                  <p className="text-sm text-[#5C5E5A]">
                    Após pagar, toque em “Continuar” para acompanhar o preparo. Se já pagou ou se passaram
                    mais de 30 minutos, consulte o restaurante antes de usar o link.
                  </p>
                  <a
                    href={checkoutResult.checkoutUrl}

                    rel="noopener noreferrer"
                    className="btn-tactile w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-lg text-sm font-semibold text-white"
                    style={{ backgroundColor: settings.primaryColor }}
                  >
                    <span>Pagar agora na InfinitePay</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              ) : (
                <div className="border border-black/10 rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#161816]">Pague diretamente à equipe.</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={resetAndClose}
                className="w-full py-3 px-4 rounded-lg border border-black/15 text-sm font-semibold text-[#161816] hover:bg-black/5 transition-colors"
              >
                Voltar ao Cardápio e Acompanhar Pedido
              </button>
            </div>
          ) : cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <ShoppingBag className="w-10 h-10 text-[#5C5E5A] mb-3 opacity-50" />
              <p className="font-display text-xl text-[#161816] mb-1">Sua sacola está vazia</p>
              <p className="text-sm text-[#5C5E5A] max-w-xs">
                Escolha pratos, petiscos ou drinks do cardápio para enviar direto para a cozinha e o bar.
              </p>
            </div>
          ) : (
            <form id="checkout-form" onSubmit={handleCheckout} className="space-y-6">
              <div className="tools suggestions">
                <strong>Para acompanhar</strong>
                {suggestions.map((i) => (
                  <button type="button" key={i.id} onClick={() => add(i)}>
                    + {i.name} · {formatBRL(i.priceCents)}
                  </button>
                ))}
              </div>
              <div className="divide-y divide-black/[0.07]">
                {cart.map((entry) => (
                  <div
                    key={`${entry.item.id}-${entry.notes || ''}`}
                    className="py-4 flex items-start justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#161816]">{entry.item.name}</p>
                      <p className="text-xs text-[#5C5E5A] mt-0.5">
                        {entry.item.kind === 'drink' ? 'Bar' : 'Cozinha'} ·{' '}
                        <span className="font-mono-num">{formatBRL(entry.item.priceCents)}</span>
                      </p>
                      {entry.notes && (
                        <p className="text-xs text-[#4B4D49] mt-1 italic">Obs.: {entry.notes}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="inline-flex items-center border border-black/15 rounded-lg">
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(entry.item.id, -1, entry.notes)}
                          className="w-8 h-8 flex items-center justify-center hover:bg-black/5"
                          aria-label="Diminuir item"
                        >
                          {entry.quantity === 1 ? (
                            <Trash2 className="w-3.5 h-3.5 text-[#5C5E5A]" />
                          ) : (
                            <Minus className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <span className="font-mono-num text-xs font-semibold px-2">{entry.quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(entry.item.id, 1, entry.notes)}
                          className="w-8 h-8 flex items-center justify-center hover:bg-black/5"
                          aria-label="Aumentar item"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Service Mode Selector */}
              <div className="pt-4 border-t border-black/[0.08]">
                <label className="block text-xs font-semibold text-[#161816] mb-2">
                  Como deseja receber seu pedido?
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {settings.enableTableService && (
                    <button
                      type="button"
                      onClick={() => setServiceType('table')}
                      className={`py-2.5 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                        serviceType === 'table'
                          ? 'text-white border-transparent'
                          : 'bg-white text-[#4B4D49] border-black/15'
                      }`}
                      style={serviceType === 'table' ? { backgroundColor: settings.primaryColor } : undefined}
                    >
                      Na Mesa
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setServiceType('pickup')}
                    className={`py-2.5 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                      serviceType === 'pickup'
                        ? 'text-white border-transparent'
                        : 'bg-white text-[#4B4D49] border-black/15'
                    }`}
                    style={serviceType === 'pickup' ? { backgroundColor: settings.primaryColor } : undefined}
                  >
                    Retirar no balcão
                  </button>
                  {canDeliver && (
                    <button
                      type="button"
                      onClick={() => setServiceType('delivery')}
                      className={`py-2.5 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                        serviceType === 'delivery'
                          ? 'text-white border-transparent'
                          : 'bg-white text-[#4B4D49] border-black/15'
                      }`}
                      style={
                        serviceType === 'delivery' ? { backgroundColor: settings.primaryColor } : undefined
                      }
                    >
                      Entrega
                    </button>
                  )}
                </div>
              </div>

              {/* Customer Inputs */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#161816] mb-1">Seu Nome</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    autoComplete="name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ex.: Mariana Silva"
                    className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#161816] mb-1">
                    WhatsApp / Telefone
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={30}
                    autoComplete="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="(31) 99999-9999"
                    className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                  />
                </div>

                {serviceType === 'table' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#161816] mb-1">Número da Mesa</label>
                    <input
                      type="text"
                      required
                      maxLength={20}
                      value={tableNumber}
                      onChange={(e) => setTableNumber(e.target.value)}
                      placeholder="Ex.: 7"
                      className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                    />
                  </div>
                )}

                {serviceType === 'delivery' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#161816] mb-1">
                      Endereço de Entrega
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={240}
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Rua, número, complemento e bairro"
                      className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#161816] mb-1">
                    Observações Gerais (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={280}
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    placeholder="Ponto da carne, talheres, troco, etc."
                    className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {errorMsg}
                </div>
              )}
              <div className="tools">
                <label>
                  Cupom
                  <input
                    value={code}
                    onChange={(e) => {
                      coupon(e.target.value);
                      applyCode('');
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    const { valid } = await api('coupon', { code });
                    applyCode(valid ? code.trim().toUpperCase() : '');
                    setErrorMsg(valid ? '' : 'Cupom inválido');
                  }}
                >
                  Aplicar cupom
                </button>
                {(serviceType !== 'delivery' || settings.payOnDelivery) && (
                  <label>
                    <input
                      type="checkbox"
                      disabled={!settings.online}
                      checked={counter}
                      onChange={(e) => payHere(e.target.checked)}
                    />{' '}
                    {serviceType === 'delivery' ? 'Pagar na entrega' : 'Pagar no estabelecimento'}
                  </label>
                )}
                <label>
                  Dividir a conta entre{' '}
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={split}
                    onChange={(e) => divide(Math.min(50, Math.max(1, Math.floor(+e.target.value))))}
                  />{' '}
                  pessoas
                </label>
                {split > 1 && (
                  <p>
                    {split - (totalCents % split)} × {formatBRL(Math.floor(totalCents / split))}
                    {totalCents % split > 0 && (
                      <>
                        {' '}
                        + {totalCents % split} × {formatBRL(Math.floor(totalCents / split) + 1)}
                      </>
                    )}
                    . Acerto entre os participantes, cobrança única.
                  </p>
                )}
              </div>
            </form>
          )}
        </div>

        {/* Drawer Footer */}
        {!checkoutResult && cart.length > 0 && (
          <div className="p-6 border-t border-black/[0.08] bg-[#F7F6F2] space-y-4">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#5C5E5A]">
                <span>Subtotal</span>
                <span className="font-mono-num">{formatBRL(subtotalCents)}</span>
              </div>
              {deal.savings > 0 && (
                <p>
                  {deal.label} − {formatBRL(deal.savings)}
                </p>
              )}
              {deliveryFeeCents > 0 && (
                <div className="flex justify-between text-[#5C5E5A]">
                  <span>Taxa de entrega</span>
                  <span className="font-mono-num">{formatBRL(deliveryFeeCents)}</span>
                </div>
              )}
              <div className="flex justify-between font-semibold text-[#161816] text-base pt-1.5 border-t border-black/10">
                <span>Total</span>
                <span className="font-mono-num">{formatBRL(totalCents)}</span>
              </div>
            </div>

            <button
              type="submit"
              form="checkout-form"
              disabled={isSubmitting || settings.accepting === false}
              className="btn-tactile w-full py-3.5 px-5 rounded-lg text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-60"
              style={{ backgroundColor: settings.primaryColor }}
            >
              <CreditCard className="w-4 h-4" />
              <span>
                {settings.accepting === false
                  ? 'Loja fechada'
                  : isSubmitting
                    ? 'Enviando pedido…'
                    : counter && (serviceType !== 'delivery' || !!settings.payOnDelivery)
                      ? 'Enviar pedido'
                      : 'Finalizar com InfinitePay'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
