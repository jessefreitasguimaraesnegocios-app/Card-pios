import { ShoppingBag } from 'lucide-react';
import { RestaurantSettings } from '../types/restaurant';
import { formatBRL } from '../utils/format';

export type AppView = 'menu' | 'board' | 'admin';

interface StorefrontHeaderProps {
  settings: RestaurantSettings;
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  cartCount: number;
  cartSubtotalCents: number;
  onOpenCart: () => void;
}

export function StorefrontHeader({
  settings,
  activeView,
  onChangeView,
  cartCount,
  cartSubtotalCents,
  onOpenCart,
}: StorefrontHeaderProps) {
  if (activeView === 'admin')
    return (
      <button className="backshop" onClick={() => onChangeView('menu')}>
        ← Voltar ao cardápio
      </button>
    );
  const handleNavAnchor = (sectionId: string) => {
    if (activeView !== 'menu') {
      onChangeView('menu');
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-black/[0.08] bg-[var(--brand-bg)]/95 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-line Wordmark */}
        <button
          type="button"
          onClick={() => onChangeView('menu')}
          className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#161816] min-w-0 truncate text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] rounded"
        >
          {settings.logo && (
            <img src={settings.logo} alt="" className="inline-block size-8 object-contain mr-2" />
          )}
          {settings.name}
        </button>

        {/* Zone 2: 4 Single-line Navigation Links */}
        <nav className="flex items-center gap-4 sm:gap-6 text-sm font-medium text-[#5C5E5A] overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => handleNavAnchor('cardapio')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeView === 'menu'
                ? 'border-[var(--brand-primary)] text-[#161816]'
                : 'border-transparent hover:text-[#161816]'
            }`}
          >
            Cardápio
          </button>
          <button
            type="button"
            onClick={() => handleNavAnchor('a-casa')}
            className="hidden sm:inline-block whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-[#161816] transition-colors"
          >
            A Casa
          </button>
          <button
            type="button"
            onClick={() => onChangeView('board')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeView === 'board'
                ? 'border-[var(--brand-primary)] text-[#161816]'
                : 'border-transparent hover:text-[#161816]'
            }`}
          >
            Painel TV
          </button>
          <button
            type="button"
            onClick={() => onChangeView('admin')}
            className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-[#161816]"
          >
            Gerenciar
          </button>
        </nav>

        {/* Zone 3: 1 Primary Action Button */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            className="btn-tactile inline-flex items-center gap-2.5 px-4 py-2 rounded-lg text-sm font-semibold text-white whitespace-nowrap shrink-0 shadow-sm"
            style={{ backgroundColor: settings.primaryColor }}
            aria-label="Abrir sacola de pedidos"
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Sacola</span>
            <span className="font-mono-num text-xs px-1.5 py-0.5 rounded bg-white/15">
              {cartCount > 0 ? `${cartCount} · ${formatBRL(cartSubtotalCents)}` : '0'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
