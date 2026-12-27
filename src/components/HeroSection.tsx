import { ArrowRight, Clock, MapPin, Music, Smile } from 'lucide-react';
import { RestaurantSettings } from '../types/restaurant';
import { getBeloHorizonteOpenStatus } from '../utils/format';

interface HeroSectionProps {
  settings: RestaurantSettings;
  onExploreMenu: () => void;
  onOpenBoard: () => void;
}

export function HeroSection({ settings, onExploreMenu, onOpenBoard }: HeroSectionProps) {
  const openStatus = getBeloHorizonteOpenStatus(settings.hoursSchedule);

  const infoCards = [
    settings.showHours && {
      key: 'hours',
      icon: Clock,
      kicker: settings.accepting === false ? 'Pedidos fechados' : 'Horário de hoje',
      title: `Hoje: ${openStatus.todayHours}`,
      subtitle: settings.hoursLunchNote || '',
    },
    settings.showKidsSpace && {
      key: 'kids',
      icon: Smile,
      kicker: 'Espaço Família',
      title: settings.kidsSpaceTitle || 'Espaço Kids Monitorado',
      subtitle: settings.kidsSpaceHours || 'Brinquedoteca com monitoras',
    },
    settings.showLiveMusic && {
      key: 'music',
      icon: Music,
      kicker: 'Programação',
      title: settings.liveMusicTitle || 'Música ao Vivo',
      subtitle: settings.liveMusicSchedule || settings.liveMusicArtist,
    },
    {
      key: 'address',
      icon: MapPin,
      kicker: settings.neighborhood || 'Localização',
      title: settings.address,
      subtitle: settings.instagram ? `Instagram ${settings.instagram}` : settings.phone,
    },
  ].filter(Boolean) as Array<{
    key: string;
    icon: typeof Clock;
    kicker: string;
    title: string;
    subtitle: string;
  }>;

  return (
    <section className="border-b border-black/[0.08]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-4 lg:pt-12 lg:pb-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Editorial Copy Column */}
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#5C5E5A] mb-5">
                <span>{settings.neighborhood}</span>
                {settings.neighborhood && settings.address && <span aria-hidden="true">·</span>}
                <span>{settings.address}</span>
                {settings.instagram && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{settings.instagram}</span>
                  </>
                )}
              </div>

              <h1
                className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold leading-[1.08] tracking-tight text-[#161816] mb-5"
                style={{ textWrap: 'balance' }}
              >
                {settings.name}
              </h1>

              <p className="text-base sm:text-lg text-[#4B4D49] leading-relaxed max-w-xl mb-8">
                {settings.tagline}
              </p>

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onExploreMenu}
                  className="btn-tactile inline-flex items-center gap-2.5 px-6 py-3.5 rounded-lg text-sm font-semibold text-white whitespace-nowrap shrink-0 shadow-sm"
                  style={{ backgroundColor: settings.primaryColor }}
                >
                  <span>Explorar Cardápio</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onOpenBoard}
                  className="btn-tactile inline-flex items-center gap-2 px-5 py-3.5 rounded-lg text-sm font-semibold text-[#161816] bg-white border border-black/15 hover:border-black/30 whitespace-nowrap shrink-0"
                >
                  <span>Acompanhar Pedidos na Tela</span>
                </button>
              </div>
            </div>

            <div className="mt-10 pt-6 border-t border-black/[0.08] hidden sm:flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#5C5E5A]">
              <span>Pedido direto para Cozinha & Bar</span>
              <span aria-hidden="true">·</span>
              <span>
                {settings.online
                  ? 'Pagamento via InfinitePay (Pix e cartão)'
                  : 'Pagamento no estabelecimento'}
              </span>
              {settings.enableTableService && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Consumo na Mesa ou Retirada</span>
                </>
              )}
            </div>
          </div>

          {/* Editorial Photography Column */}
          <div className="lg:col-span-6 -order-1 lg:order-none">
            <div className="relative h-48 sm:h-96 lg:h-full lg:min-h-[340px] rounded-xl overflow-hidden bg-[#1D221F] border border-black/10">
              {settings.heroImageUrl ? (
                <img
                  src={settings.heroImageUrl}
                  alt={`Ambiente do restaurante ${settings.name}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center text-white/80 font-display text-3xl"
                  style={{
                    background: `linear-gradient(135deg, ${settings.primaryColor}, ${settings.accentColor})`,
                  }}
                >
                  {settings.name}
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent pointer-events-none" />
              <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4 text-white">
                <div>
                  <p className="text-xs text-white/80 mb-1">
                    {settings.accepting === false ? 'Pedidos fechados' : 'Recebendo pedidos'}
                  </p>
                  <p className="font-display text-lg sm:text-xl font-medium leading-snug">{settings.name}</p>
                </div>
                {settings.showHours && (
                  <span className="font-mono-num text-xs px-3 py-1.5 rounded-md bg-black/50 backdrop-blur-sm border border-white/20 whitespace-nowrap shrink-0">
                    {openStatus.todayHours}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Operational Strip */}
        <div className="mt-8 pt-8 border-t border-black/[0.08] hidden sm:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {infoCards.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.key} className="flex items-start gap-3.5">
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-white"
                  style={{ backgroundColor: settings.accentColor }}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#5C5E5A]">{card.kicker}</p>
                  <p className="text-sm font-semibold text-[#161816] truncate mt-0.5">{card.title}</p>
                  <p className="text-xs text-[#5C5E5A] mt-0.5 line-clamp-2">{card.subtitle}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
