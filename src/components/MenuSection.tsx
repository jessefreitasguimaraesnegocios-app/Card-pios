import { table } from '../lib/store';
import { useMemo, useState } from 'react';
import { Minus, Plus, Search, Utensils, Wine, X } from 'lucide-react';
import { Category, ItemKind, MenuItem, RestaurantSettings } from '../types/restaurant';
import { formatBRL } from '../utils/format';

interface MenuSectionProps {
  settings: RestaurantSettings;
  categories: Category[];
  items: MenuItem[];
  cartQuantities: Record<string, number>;
  onAddToCart: (item: MenuItem, quantity?: number, notes?: string) => void;
  onUpdateCartQuantity: (itemId: string, delta: number) => void;
}

export function MenuSection({
  settings,
  categories,
  items,
  cartQuantities,
  onAddToCart,
  onUpdateCartQuantity,
}: MenuSectionProps) {
  const [kindFilter, setKindFilter] = useState<'all' | ItemKind>('all');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [detailItem, setDetailItem] = useState<MenuItem | null>(null);
  const [extras, setExtras] = useState<MenuItem[]>([]);
  const [modalQty, setModalQty] = useState(1);
  const [modalNotes, setModalNotes] = useState('');

  const activeCategories = useMemo(
    () =>
      categories
        .filter((c) => c.active && (kindFilter === 'all' || c.kind === kindFilter))
        .sort((a, b) => a.order - b.order),
    [categories, kindFilter],
  );

  const categoryNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    categories.forEach((c) => {
      map[c.id] = c.name;
    });
    return map;
  }, [categories]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter((item) => {
        if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
        if (selectedCategoryId !== 'all' && item.categoryId !== selectedCategoryId) return false;
        if (q) {
          const hay = `${item.name} ${item.description} ${item.portionInfo}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.sold || b.sold) return (b.sold || 0) - (a.sold || 0);
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        return a.order - b.order;
      });
  }, [items, kindFilter, selectedCategoryId, searchQuery]);

  const handleKindChange = (next: 'all' | ItemKind) => {
    setKindFilter(next);
    setSelectedCategoryId('all');
  };

  const openDetailModal = (item: MenuItem) => {
    setDetailItem(item);
    setModalQty(1);
    setExtras([]);
    setModalNotes('');
  };

  const handleConfirmModal = () => {
    if (!detailItem) return;
    onAddToCart(detailItem, modalQty, modalNotes);
    for (const extra of extras) onAddToCart(extra, modalQty, 'Adicional de ' + detailItem.name);
    setDetailItem(null);
  };

  return (
    <section id="cardapio" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
        <div>
          <p className="text-xs font-medium text-[#5C5E5A] mb-2">Cardápio Digital · Cozinha & Bar</p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#161816] tracking-tight">
            {table && settings.enableTableService
              ? 'Cardápio · Mesa ' + table
              : 'Para compartilhar, almoçar e brindar'}
          </h2>
        </div>

        {/* Search + Segmented Kind Control */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#5C5E5A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar prato, petisco ou drink..."
              className="w-full sm:w-64 pl-10 pr-4 py-2.5 text-sm bg-white border border-black/12 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
            />
          </div>

          <div className="inline-flex items-center p-1 bg-black/[0.05] rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => handleKindChange('all')}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                kindFilter === 'all'
                  ? 'bg-white text-[#161816] shadow-sm'
                  : 'text-[#5C5E5A] hover:text-[#161816]'
              }`}
            >
              Tudo
            </button>
            <button
              type="button"
              onClick={() => handleKindChange('food')}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                kindFilter === 'food'
                  ? 'bg-white text-[#161816] shadow-sm'
                  : 'text-[#5C5E5A] hover:text-[#161816]'
              }`}
            >
              Comidas
            </button>
            <button
              type="button"
              onClick={() => handleKindChange('drink')}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                kindFilter === 'drink'
                  ? 'bg-white text-[#161816] shadow-sm'
                  : 'text-[#5C5E5A] hover:text-[#161816]'
              }`}
            >
              Bebidas
            </button>
          </div>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="sticky top-16 z-20 bg-[var(--brand-bg)] py-3 flex items-center gap-2 overflow-x-auto mb-8 border-b border-black/[0.08]">
        <button
          type="button"
          onClick={() => setSelectedCategoryId('all')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors border ${
            selectedCategoryId === 'all'
              ? 'text-white border-transparent'
              : 'bg-white text-[#4B4D49] border-black/10 hover:border-black/25'
          }`}
          style={selectedCategoryId === 'all' ? { backgroundColor: settings.primaryColor } : undefined}
        >
          Todas as categorias
        </button>

        {activeCategories.map((cat) => {
          const isActive = selectedCategoryId === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategoryId(cat.id)}
              className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors border ${
                isActive
                  ? 'text-white border-transparent'
                  : 'bg-white text-[#4B4D49] border-black/10 hover:border-black/25'
              }`}
              style={isActive ? { backgroundColor: settings.primaryColor } : undefined}
            >
              {cat.name}
            </button>
          );
        })}
      </div>

      {/* Menu Grid */}
      {filteredItems.length === 0 ? (
        <div className="bg-white border border-black/10 rounded-xl p-12 text-center">
          <p className="font-display text-xl text-[#161816] mb-2">Nenhum item encontrado</p>
          <p className="text-sm text-[#5C5E5A]">
            Limpe o filtro ou selecione outra categoria para ver o cardápio completo.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
          {filteredItems.map((item) => {
            const qtyInCart = cartQuantities[item.id] || 0;
            const categoryLabel =
              categoryNameMap[item.categoryId] || (item.kind === 'food' ? 'Cozinha' : 'Bar');
            const IconFallback = item.kind === 'drink' ? Wine : Utensils;

            return (
              <article
                key={item.id}
                className={`card-editorial bg-white border border-black/[0.08] rounded-xl overflow-hidden flex flex-col ${
                  !item.available ? 'opacity-65' : ''
                }`}
              >
                {/* Media Slot */}
                <button
                  type="button"
                  onClick={() => openDetailModal(item)}
                  className="relative aspect-[4/3] w-full overflow-hidden bg-[#ECEAE2] text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                >
                  {item.imageUrl ? (
                    <img
                      loading="lazy"
                      src={item.imageUrl}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div
                      className="w-full h-full flex flex-col items-center justify-center p-6 text-center"
                      style={{
                        background:
                          item.kind === 'drink'
                            ? `linear-gradient(145deg, ${settings.primaryColor}14, ${settings.accentColor}24)`
                            : `linear-gradient(145deg, ${settings.accentColor}16, ${settings.primaryColor}18)`,
                      }}
                    >
                      <div
                        className="w-12 h-12 rounded-full flex items-center justify-center mb-3 text-white"
                        style={{
                          backgroundColor:
                            item.kind === 'drink' ? settings.primaryColor : settings.accentColor,
                        }}
                      >
                        <IconFallback className="w-5 h-5" />
                      </div>
                      <span className="font-display text-lg font-medium text-[#161816] line-clamp-2 max-w-[220px]">
                        {item.name}
                      </span>
                      <span className="text-xs text-[#5C5E5A] mt-1">
                        {item.kind === 'drink' ? 'Preparado no Bar' : 'Preparado na Cozinha'}
                      </span>
                    </div>
                  )}

                  {!item.available && (
                    <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                      <span className="px-3 py-1.5 rounded-md bg-white text-[#161816] text-xs font-semibold">
                        Indisponível hoje
                      </span>
                    </div>
                  )}
                </button>

                {/* Card Body */}
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#5C5E5A] mb-2">
                      <span>{item.sold ? 'Mais vendido · ' + item.sold + ' vendidos' : categoryLabel}</span>
                      {item.portionInfo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.portionInfo}</span>
                        </>
                      )}
                      {item.featured && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span style={{ color: settings.accentColor }} className="font-semibold">
                            Sugestão da casa
                          </span>
                        </>
                      )}
                    </div>

                    <button type="button" onClick={() => openDetailModal(item)} className="text-left group">
                      <h3 className="text-lg font-semibold text-[#161816] group-hover:underline decoration-black/30 underline-offset-4">
                        {item.name}
                      </h3>
                    </button>

                    <p className="text-sm text-[#5C5E5A] leading-relaxed mt-2 line-clamp-3">
                      {item.description}
                    </p>
                  </div>

                  {/* Price & Add Controls */}
                  <div className="pt-5 mt-5 border-t border-black/[0.06] flex items-center justify-between gap-3">
                    <span className="font-mono-num text-base font-semibold text-[#161816]">
                      {formatBRL(item.priceCents)}
                    </span>

                    {!item.available ? (
                      <span className="text-xs font-medium text-[#5C5E5A]">Esgotado</span>
                    ) : qtyInCart > 0 ? (
                      <div className="inline-flex items-center border border-black/15 rounded-lg bg-[#F7F6F2]">
                        <button
                          type="button"
                          onClick={() => onUpdateCartQuantity(item.id, -1)}
                          className="w-10 h-10 flex items-center justify-center text-[#161816] hover:bg-black/5 rounded-l-lg transition-colors"
                          aria-label={`Remover uma unidade de ${item.name}`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono-num text-sm font-semibold px-2.5 text-[#161816]">
                          {qtyInCart}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateCartQuantity(item.id, 1)}
                          className="w-10 h-10 flex items-center justify-center text-[#161816] hover:bg-black/5 rounded-r-lg transition-colors"
                          aria-label={`Adicionar mais uma unidade de ${item.name}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddToCart(item, 1)}
                        className="btn-tactile px-4 py-2.5 rounded-lg text-xs font-semibold text-white whitespace-nowrap shrink-0"
                        style={{ backgroundColor: settings.primaryColor }}
                      >
                        Adicionar
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Item Detail & Observation Modal */}
      {detailItem && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={detailItem.name}
        >
          <div className="bg-white rounded-xl max-w-lg w-full max-h-[92dvh] overflow-y-auto border border-black/10 shadow-2xl">
            <div className="relative aspect-[16/10] bg-[#ECEAE2]">
              {detailItem.imageUrl ? (
                <img
                  src={detailItem.imageUrl}
                  alt={detailItem.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  className="w-full h-full flex flex-col items-center justify-center p-6 text-center"
                  style={{
                    background: `linear-gradient(145deg, ${settings.primaryColor}18, ${settings.accentColor}26)`,
                  }}
                >
                  <span className="font-display text-2xl font-semibold text-[#161816]">
                    {detailItem.name}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="absolute top-3 right-3 w-10 h-10 rounded-full bg-white/95 text-[#161816] flex items-center justify-center shadow-md hover:bg-white transition-colors"
                aria-label="Fechar detalhes"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6">
              <div className="flex items-center gap-2 text-xs text-[#5C5E5A] mb-2">
                <span>{categoryNameMap[detailItem.categoryId] || 'Cardápio'}</span>
                <span aria-hidden="true">·</span>
                <span>{detailItem.kind === 'drink' ? 'Preparo no Bar' : 'Preparo na Cozinha'}</span>
                {detailItem.portionInfo && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{detailItem.portionInfo}</span>
                  </>
                )}
              </div>

              <h3 className="font-display text-2xl font-semibold text-[#161816]">{detailItem.name}</h3>
              <p className="text-sm text-[#4B4D49] leading-relaxed mt-2">{detailItem.description}</p>
              {detailItem.sizeGroup && (
                <fieldset className="mt-4 flex flex-wrap gap-2">
                  <legend>Tamanho</legend>
                  {items
                    .filter((x) => x.sizeGroup === detailItem.sizeGroup)
                    .map((x) => (
                      <button
                        key={x.id}
                        disabled={!x.available}
                        aria-pressed={x.id === detailItem.id}
                        className="rounded-xl border p-3 aria-pressed:bg-emerald-900 aria-pressed:text-white disabled:opacity-40"
                        onClick={() => {
                          setExtras([]);
                          setDetailItem(x);
                        }}
                      >
                        {x.portionInfo || x.name} · {formatBRL(x.priceCents)}
                      </button>
                    ))}
                </fieldset>
              )}

              <div className="mt-5">
                <label className="block text-xs font-semibold text-[#161816] mb-1.5">
                  <datalist id="preferences">
                    {['Sem cebola', 'Sem gelo', 'Molho à parte', 'Sem açúcar', 'Sem sal'].map((v) => (
                      <option key={v} value={v} />
                    ))}
                  </datalist>
                  Personalização para {detailItem.kind === 'drink' ? 'o Bar' : 'a Cozinha'} (opcional)
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={modalNotes}
                  onChange={(e) => setModalNotes(e.target.value)}
                  list="preferences"
                  placeholder={
                    detailItem.kind === 'drink'
                      ? 'Ex.: Pouco gelo, sem açúcar, limão espremido...'
                      : 'Ex.: Carne ao ponto, sem cebola, molho à parte...'
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                />
              </div>

              <details className="mt-4 text-sm">
                <summary className="cursor-pointer">Adicionar acompanhamentos e bebidas</summary>
                {items
                  .filter(
                    (i) =>
                      i.available &&
                      i.id !== detailItem.id &&
                      (!detailItem.sizeGroup || i.sizeGroup !== detailItem.sizeGroup) &&
                      (!detailItem.addonIds?.length || detailItem.addonIds.includes(i.id)),
                  )
                  .map((i) => (
                    <label key={i.id} className="block py-2">
                      <input
                        type="checkbox"
                        checked={extras.some((x) => x.id === i.id)}
                        onChange={(e) =>
                          setExtras(e.target.checked ? [...extras, i] : extras.filter((x) => x.id !== i.id))
                        }
                      />{' '}
                      {i.name} + {formatBRL(i.priceCents)}
                    </label>
                  ))}
              </details>
              <div className="mt-6 pt-5 border-t border-black/10 flex items-center justify-between gap-4">
                <div className="inline-flex items-center border border-black/15 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                    className="w-11 h-11 flex items-center justify-center hover:bg-black/5"
                    aria-label="Diminuir quantidade"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="font-mono-num text-sm font-semibold px-3">{modalQty}</span>
                  <button
                    type="button"
                    onClick={() => setModalQty((q) => Math.min(20, q + 1))}
                    className="w-11 h-11 flex items-center justify-center hover:bg-black/5"
                    aria-label="Aumentar quantidade"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!detailItem.available}
                  onClick={handleConfirmModal}
                  className="btn-tactile flex-1 py-3 px-5 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
                  style={{ backgroundColor: settings.primaryColor }}
                >
                  {detailItem.available
                    ? `Adicionar · ${formatBRL((detailItem.priceCents + extras.reduce((n, i) => n + i.priceCents, 0)) * modalQty)}`
                    : 'Indisponível no momento'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
