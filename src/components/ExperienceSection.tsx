import { Check, Clock, MapPin, Music, Phone, Smile } from 'lucide-react';
import { RestaurantSettings } from '../types/restaurant';

interface ExperienceSectionProps {
  settings: RestaurantSettings;
}

const DAY_LABELS: Array<{ key: keyof RestaurantSettings['hoursSchedule']; label: string }> = [
  { key: 'seg', label: 'Segunda-feira' },
  { key: 'ter', label: 'Terça-feira' },
  { key: 'qua', label: 'Quarta-feira' },
  { key: 'qui', label: 'Quinta-feira' },
  { key: 'sex', label: 'Sexta-feira' },
  { key: 'sab', label: 'Sábado' },
  { key: 'dom', label: 'Domingo' },
];

export function ExperienceSection({ settings }: ExperienceSectionProps) {
  const hasAnyOptionalBlock =
    settings.showHours ||
    settings.showKidsSpace ||
    settings.showLiveMusic ||
    (settings.showAmenities && settings.amenities.length > 0);

  if (!hasAnyOptionalBlock) return null;

  return (
    <section id="a-casa" className="border-t border-black/[0.08] bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-medium text-[#5C5E5A] mb-2">
            Informações da Casa · {settings.neighborhood}
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#161816] tracking-tight">
            Estrutura, horários e experiência completa
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12">
          {/* Horário de Funcionamento (Opcional via Admin) */}
          {settings.showHours && (
            <div className="lg:col-span-5 border border-black/10 rounded-xl p-6 sm:p-7 bg-[#F7F6F2]">
              <div className="flex items-center gap-3 mb-4">
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-white"
                  style={{ backgroundColor: settings.primaryColor }}
                >
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-semibold text-[#161816]">
                    Horário de Funcionamento
                  </h3>
                  <p className="text-xs text-[#5C5E5A]">Horário oficial de Brasília</p>
                </div>
              </div>

              {settings.hoursSummary && (
                <p className="text-sm text-[#4B4D49] leading-relaxed mb-5">
                  {settings.hoursSummary}
                </p>
              )}

              <dl className="divide-y divide-black/[0.07]">
                {DAY_LABELS.map((day) => (
                  <div key={day.key} className="py-2.5 flex items-center justify-between text-sm">
                    <dt className="text-[#4B4D49] font-medium">{day.label}</dt>
                    <dd className="font-mono-num text-[#161816] font-medium">
                      {settings.hoursSchedule?.[day.key] || '11:00 – 23:00'}
                    </dd>
                  </div>
                ))}
              </dl>

              {settings.hoursLunchNote && (
                <p className="mt-5 pt-4 border-t border-black/[0.07] text-xs text-[#5C5E5A] leading-relaxed">
                  {settings.hoursLunchNote}
                </p>
              )}
            </div>
          )}

          {/* Espaços Opcionais: Espaço Kids, Música ao Vivo, Comodidades */}
          <div className={settings.showHours ? 'lg:col-span-7 space-y-6' : 'lg:col-span-12 space-y-6'}>
            {settings.showKidsSpace && (
              <div className="border border-black/10 rounded-xl p-6 sm:p-7">
                <div className="flex flex-wrap items-start justify-between gap-4 mb-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: settings.accentColor }}
                    >
                      <Smile className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs text-[#5C5E5A]">Espaço para Crianças</p>
                      <h3 className="font-display text-xl font-semibold text-[#161816]">
                        {settings.kidsSpaceTitle}
                      </h3>
                    </div>
                  </div>
                  {settings.kidsSpaceFee && (
                    <span className="font-mono-num text-xs font-medium text-[#161816] text-right break-words min-w-0">
                      {settings.kidsSpaceFee}
                    </span>
                  )}
                </div>
                <p className="text-sm text-[#4B4D49] leading-relaxed">
                  {settings.kidsSpaceDescription}
                </p>
                {settings.kidsSpaceHours && (
                  <p className="text-xs font-medium text-[#5C5E5A] mt-3">
                    Funcionamento do espaço: {settings.kidsSpaceHours}
                  </p>
                )}
              </div>
            )}

            {settings.showLiveMusic && (
              <div className="border border-black/10 rounded-xl p-6 sm:p-7">
                <div className="flex flex-wrap items-start justify-between gap-4 mb-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: settings.primaryColor }}
                    >
                      <Music className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs text-[#5C5E5A]">Atração Musical</p>
                      <h3 className="font-display text-xl font-semibold text-[#161816]">
                        {settings.liveMusicTitle}
                      </h3>
                    </div>
                  </div>
                  {settings.liveMusicCover && (
                    <span className="font-mono-num text-xs font-medium text-[#161816] text-right break-words min-w-0">
                      {settings.liveMusicCover}
                    </span>
                  )}
                </div>
                <p className="text-sm text-[#4B4D49] leading-relaxed">
                  {settings.liveMusicArtist}
                </p>
                {settings.liveMusicSchedule && (
                  <p className="text-xs font-medium text-[#5C5E5A] mt-3">
                    Agenda: {settings.liveMusicSchedule}
                  </p>
                )}
              </div>
            )}

            {settings.showAmenities && settings.amenities.length > 0 && (
              <div className="border border-black/10 rounded-xl p-6 sm:p-7">
                <h3 className="font-display text-xl font-semibold text-[#161816] mb-4">
                  Diferenciais da Casa
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {settings.amenities.map((amenity, idx) => (
                    <div key={idx} className="flex items-center gap-2.5 text-sm text-[#4B4D49]">
                      <Check
                        className="w-4 h-4 shrink-0"
                        style={{ color: settings.primaryColor }}
                      />
                      <span>{amenity}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm text-[#4B4D49]">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#5C5E5A]" />
                <span>{settings.address}</span>
              </div>
              {settings.phone && (
                <div className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-[#5C5E5A]" />
                  <span className="font-mono-num">{settings.phone}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
