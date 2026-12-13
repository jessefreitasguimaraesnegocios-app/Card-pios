import { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  Volume2,
  VolumeX,
  Wine,
} from 'lucide-react';
import { OrderBoardEntry, RestaurantSettings, StationStatus } from '../types/restaurant';
import { playReadyChime } from '../utils/format';

interface OrderBoardViewProps {
  settings: RestaurantSettings;
  entries: OrderBoardEntry[];
  highlightedOrderNsu: string | null;
}

function stationLabel(status: StationStatus, station: string): string {
  if (status === 'ready') return `${station}: Pronto`;
  if (status === 'preparing') return `${station}: Preparando`;
  if (status === 'pending') return `${station}: Na fila`;
  return '';
}

export function OrderBoardView({
  settings,
  entries,
  highlightedOrderNsu,
}: OrderBoardViewProps) {
  const [soundEnabled, setSoundEnabled] = useState(true);
  const prevReadyIdsRef = useRef<Set<string>>(new Set());

  const activePreparing = entries.filter(
    (e) =>
      e.overallStatus === 'pending' ||
      e.overallStatus === 'paid' ||
      e.overallStatus === 'preparing'
  );

  const readyToServe = entries.filter((e) => e.overallStatus === 'ready');

  useEffect(() => {
    const currentReadyIds = new Set(readyToServe.map((r) => r.id));
    let hasNewlyReady = false;
    for (const id of currentReadyIds) {
      if (!prevReadyIdsRef.current.has(id)) {
        hasNewlyReady = true;
      }
    }
    if (hasNewlyReady && prevReadyIdsRef.current.size > 0 && soundEnabled) {
      playReadyChime();
    }
    prevReadyIdsRef.current = currentReadyIds;
  }, [readyToServe, soundEnabled]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 mb-8 border-b border-black/[0.08]">
        <div>
          <p className="text-xs font-medium text-[#5C5E5A] mb-1">
            Painel ao Vivo · Cozinha & Bar
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#161816]">
            Chamada de Pedidos
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setSoundEnabled((s) => !s)}
          className="btn-tactile inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-black/15 bg-white text-xs font-semibold text-[#161816] whitespace-nowrap shrink-0"
        >
          {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          <span>{soundEnabled ? 'Alerta Sonoro Ligado' : 'Alerta Sonoro Desligado'}</span>
        </button>
      </div>

      {/* Two-Column Board */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Preparing Column */}
        <div className="lg:col-span-5 bg-white border border-black/10 rounded-xl p-6">
          <div className="flex items-center justify-between pb-4 mb-5 border-b border-black/[0.07]">
            <div className="flex items-center gap-2.5">
              <Clock className="w-5 h-5 text-[#5C5E5A]" />
              <h2 className="font-display text-xl font-semibold text-[#161816]">
                Em Preparo
              </h2>
            </div>
            <span className="font-mono-num text-xs font-semibold text-[#5C5E5A]">
              {activePreparing.length} pedidos
            </span>
          </div>

          {activePreparing.length === 0 ? (
            <p className="text-sm text-[#5C5E5A] py-8 text-center">
              Nenhum pedido em preparo no momento.
            </p>
          ) : (
            <div className="space-y-4">
              {activePreparing.map((order) => {
                const isMine = highlightedOrderNsu === order.orderNsu;
                return (
                  <div
                    key={order.id}
                    className={`p-4 rounded-xl border transition-colors ${
                      isMine
                        ? 'border-[#16382C] bg-[#F7F6F2]'
                        : 'border-black/[0.08] bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono-num text-2xl font-bold text-[#161816]">
                          {order.orderNumber}
                        </span>
                        <span className="text-sm font-semibold text-[#4B4D49]">
                          {order.displayLabel}
                        </span>
                      </div>
                      {isMine && (
                        <span className="text-xs font-semibold text-[#16382C]">Seu pedido</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 mt-3 text-xs text-[#5C5E5A]">
                      {order.hasFood && (
                        <span className="inline-flex items-center gap-1.5">
                          <ChefHat className="w-3.5 h-3.5" />
                          <span>{stationLabel(order.kitchenStatus, 'Cozinha')}</span>
                        </span>
                      )}
                      {order.hasFood && order.hasDrink && <span aria-hidden="true">·</span>}
                      {order.hasDrink && (
                        <span className="inline-flex items-center gap-1.5">
                          <Wine className="w-3.5 h-3.5" />
                          <span>{stationLabel(order.barStatus, 'Bar')}</span>
                        </span>
                      )}
                    </div>

                    {order.customerMessage && (
                      <p className="mt-2.5 text-xs text-[#4B4D49] bg-black/[0.04] px-3 py-2 rounded-lg">
                        {order.customerMessage}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Ready Column */}
        <div
          className="lg:col-span-7 rounded-xl p-6 text-white"
          style={{ backgroundColor: settings.primaryColor }}
        >
          <div className="flex items-center justify-between pb-4 mb-5 border-b border-white/15">
            <div className="flex items-center gap-2.5">
              <BellRing className="w-5 h-5" />
              <h2 className="font-display text-2xl font-semibold">
                Prontos agora
              </h2>
            </div>
            <span className="font-mono-num text-xs text-white/80">
              {readyToServe.length} prontos
            </span>
          </div>

          {readyToServe.length === 0 ? (
            <div className="py-12 text-center text-white/75 text-sm">
              Assim que Cozinha ou Bar finalizarem um pedido, o número e a mensagem aparecerão aqui.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {readyToServe.map((order) => (
                <div
                  key={order.id}
                  className="bg-white text-[#161816] rounded-xl p-5 shadow-lg flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="font-mono-num text-3xl font-bold text-[#161816]">
                        {order.orderNumber}
                      </span>
                      <CheckCircle2
                        className="w-6 h-6 shrink-0"
                        style={{ color: settings.primaryColor }}
                      />
                    </div>
                    <p className="text-base font-semibold text-[#161816]">
                      {order.displayLabel}
                    </p>
                    <p className="text-xs text-[#5C5E5A] mt-0.5">
                      {order.serviceType === 'table'
                        ? 'Entrega na mesa'
                        : order.serviceType === 'delivery'
                          ? 'Saiu para entrega'
                          : 'Retirar no balcão'}
                    </p>
                  </div>

                  {order.customerMessage && (
                    <div className="mt-4 pt-3 border-t border-black/10">
                      <p className="text-sm font-medium text-[#161816]">
                        {order.customerMessage}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function LiveCustomerOrderBar({
  order,
  settings,
  onOpenBoard,
}: {
  order: OrderBoardEntry;
  settings: RestaurantSettings;
  onOpenBoard: () => void;
}) {
  const isReady = order.overallStatus === 'ready';

  return (
    <div className="bg-white border-b border-black/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
          <span
            className="font-mono-num font-bold px-2.5 py-1 rounded text-white"
            style={{ backgroundColor: isReady ? settings.accentColor : settings.primaryColor }}
          >
            Pedido {order.orderNumber}
          </span>
          <span className="font-semibold text-[#161816]">
            {isReady ? 'Seu pedido está pronto!' : 'Acompanhando preparo:'}
          </span>
          {order.hasFood && (
            <span className="text-[#5C5E5A]">
              {stationLabel(order.kitchenStatus, 'Cozinha')}
            </span>
          )}
          {order.hasDrink && (
            <span className="text-[#5C5E5A]">
              {stationLabel(order.barStatus, 'Bar')}
            </span>
          )}
          {order.customerMessage && (
            <span className="text-[#161816] font-medium">
              · {order.customerMessage}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenBoard}
          className="text-xs font-semibold underline underline-offset-4 text-[#161816] whitespace-nowrap shrink-0"
        >
          Ver Painel TV
        </button>
      </div>
    </div>
  );
}
