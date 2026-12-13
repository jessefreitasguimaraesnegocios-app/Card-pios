import { useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  CartItem,
  RestaurantSettings,
  ServiceType,
} from '../types/restaurant';
import { formatBRL, generateOrderCode } from '../utils/format';
import { createCustomerOrder } from '../lib/firebase';

interface CartCheckoutDrawerProps {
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
  mode: 'live' | 'demo';
  checkoutUrl: string | null;
  totalCents: number;
  message?: string;
}

export function CartCheckoutDrawer({
  isOpen,
  onClose,
  settings,
  cart,
  onUpdateQuantity,
  onClearCart,
  onOrderCreated,
}: CartCheckoutDrawerProps) {
  const defaultService: ServiceType = settings.enableTableService
    ? 'table'
    : settings.enableDelivery
      ? 'delivery'
      : 'pickup';

  const [serviceType, setServiceType] = useState<ServiceType>(defaultService);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [tableNumber, setTableNumber] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [checkoutResult, setCheckoutResult] = useState<CheckoutResult | null>(null);

  if (!isOpen) return null;

  const subtotalCents = cart.reduce(
    (sum, entry) => sum + entry.item.priceCents * entry.quantity,
    0
  );
  const deliveryFeeCents =
    serviceType === 'delivery' ? settings.deliveryFeeCents || 0 : 0;
  const totalCents = subtotalCents + deliveryFeeCents;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (cart.length === 0) {
      setErrorMsg('Adicione pelo menos um item antes de finalizar.');
      return;
    }
    if (!customerName.trim()) {
      setErrorMsg('Informe seu nome para identificar o pedido.');
      return;
    }
    if (customerPhone.replace(/\D/g, '').length < 8) {
      setErrorMsg('Informe um WhatsApp ou telefone válido.');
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
      const { orderNsu, orderNumber } = generateOrderCode();

      const checkoutItems = cart.map((c) => ({
        description: c.item.name,
        price: c.item.priceCents,
        quantity: c.quantity,
      }));
      if (deliveryFeeCents > 0) {
        checkoutItems.push({
          description: 'Taxa de entrega',
          price: deliveryFeeCents,
          quantity: 1,
        });
      }

      const apiRes = await fetch('/api/checkout/infinitepay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle: settings.infinitePayHandle,
          orderNsu,
          items: checkoutItems,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          redirectUrl: `${window.location.origin}/?checkout=return&order=${orderNsu}`,
        }),
      });

      const apiData = await apiRes.json();
      if (!apiRes.ok) {
        throw new Error(apiData.error || 'Falha ao iniciar checkout InfinitePay.');
      }

      const mode: 'live' | 'demo' = apiData.mode === 'live' ? 'live' : 'demo';
      const checkoutUrl: string | null = apiData.checkoutUrl || null;

      await createCustomerOrder({
        orderNsu,
        orderNumber,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        serviceType,
        tableNumber: serviceType === 'table' ? tableNumber.trim() : '',
        deliveryAddress: serviceType === 'delivery' ? deliveryAddress.trim() : '',
        notes: orderNotes.trim(),
        items: cart.map((c) => ({
          itemId: c.item.id,
          name: c.item.name,
          priceCents: c.item.priceCents,
          quantity: c.quantity,
          kind: c.item.kind,
          notes: c.notes || '',
        })),
        subtotalCents,
        deliveryFeeCents,
        totalCents,
        status: 'pending',
        kitchenStatus: cart.some((c) => c.item.kind === 'food') ? 'pending' : 'not_applicable',
        barStatus: cart.some((c) => c.item.kind === 'drink') ? 'pending' : 'not_applicable',
        customerMessage: 'Pedido recebido! Enviado para Cozinha & Bar.',
        paymentProvider: mode === 'live' ? 'infinitepay' : 'infinitepay_demo',
        checkoutUrl: checkoutUrl || '',
      });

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
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao processar pedido.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetAndClose = () => {
    setCheckoutResult(null);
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
              {checkoutResult ? `Pedido ${checkoutResult.orderNumber}` : 'Sua Sacola'}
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
                    <p className="text-xs text-[#5C5E5A]">Pedido enviado para Cozinha & Bar</p>
                    <h3 className="font-display text-2xl font-semibold text-[#161816]">
                      Senha {checkoutResult.orderNumber}
                    </h3>
                  </div>
                </div>
                <p className="text-sm text-[#4B4D49] leading-relaxed">
                  Seu pedido já entrou na fila de preparo. Você pode acompanhar o status em tempo real no rodapé ou no <strong>Painel TV</strong>.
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
                    Clique abaixo para pagar com Pix instantâneo ou cartão de crédito em até 12x no ambiente seguro da InfinitePay.
                  </p>
                  <a
                    href={checkoutResult.checkoutUrl}
                    target="_blank"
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
                    <span className="text-sm font-semibold text-[#161816]">
                      Pré-visualização InfinitePay (Modo Demonstração)
                    </span>
                    <span className="font-mono-num text-xs text-[#5C5E5A]">
                      {checkoutResult.orderNsu}
                    </span>
                  </div>
                  <p className="text-xs text-[#5C5E5A] leading-relaxed">
                    {checkoutResult.message ||
                      'Configure sua InfiniteTag (handle) na aba Admin > InfinitePay para gerar o link real de cobrança Pix/Cartão da InfinitePay.'}
                  </p>
                  <div className="p-4 rounded-lg bg-[#F7F6F2] border border-black/10 space-y-2 text-xs text-[#4B4D49]">
                    <div className="flex justify-between">
                      <span>Métodos suportados</span>
                      <span className="font-semibold">Pix (taxa zero) · Cartão até 12x</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Valor da cobrança</span>
                      <span className="font-mono-num font-semibold">
                        {formatBRL(checkoutResult.totalCents)}
                      </span>
                    </div>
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
              {/* Itemized List */}
              <div className="divide-y divide-black/[0.07]">
                {cart.map((entry) => (
                  <div key={`${entry.item.id}-${entry.notes || ''}`} className="py-4 flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#161816]">
                        {entry.item.name}
                      </p>
                      <p className="text-xs text-[#5C5E5A] mt-0.5">
                        {entry.item.kind === 'drink' ? 'Bar' : 'Cozinha'} ·{' '}
                        <span className="font-mono-num">{formatBRL(entry.item.priceCents)}</span>
                      </p>
                      {entry.notes && (
                        <p className="text-xs text-[#4B4D49] mt-1 italic">
                          Obs.: {entry.notes}
                        </p>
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
                        <span className="font-mono-num text-xs font-semibold px-2">
                          {entry.quantity}
                        </span>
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
                      style={
                        serviceType === 'table'
                          ? { backgroundColor: settings.primaryColor }
                          : undefined
                      }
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
                    style={
                      serviceType === 'pickup'
                        ? { backgroundColor: settings.primaryColor }
                        : undefined
                    }
                  >
                    Retirar Balcão
                  </button>
                  {settings.enableDelivery && (
                    <button
                      type="button"
                      onClick={() => setServiceType('delivery')}
                      className={`py-2.5 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                        serviceType === 'delivery'
                          ? 'text-white border-transparent'
                          : 'bg-white text-[#4B4D49] border-black/15'
                      }`}
                      style={
                        serviceType === 'delivery'
                          ? { backgroundColor: settings.primaryColor }
                          : undefined
                      }
                    >
                      Delivery
                    </button>
                  )}
                </div>
              </div>

              {/* Customer Inputs */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#161816] mb-1">
                    Seu Nome
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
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
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="(31) 99999-9999"
                    className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                  />
                </div>

                {serviceType === 'table' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#161816] mb-1">
                      Número da Mesa
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={20}
                      value={tableNumber}
                      onChange={(e) => setTableNumber(e.target.value)}
                      placeholder="Ex.: 07 ou Varanda 02"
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
              disabled={isSubmitting}
              className="btn-tactile w-full py-3.5 px-5 rounded-lg text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-60"
              style={{ backgroundColor: settings.primaryColor }}
            >
              <CreditCard className="w-4 h-4" />
              <span>
                {isSubmitting
                  ? 'Enviando pedido e gerando InfinitePay...'
                  : 'Finalizar com InfinitePay'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
