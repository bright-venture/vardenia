import { Link } from '../../i18n/routing'
import { subcategoryLabel } from '../../lib/labels'

// Suggestions for questions to ask, never claims about a venue's policies.
const checks: Record<string, [string, string]> = {
  restaurants: [
    'Ask when the kitchen closes and whether you need a reservation.',
    'اسأل عن موعد إقفال المطبخ وما إذا كان الحجز ضرورياً.',
  ],
  cafes: [
    'If you’re going for breakfast, ask what time they stop serving it.',
    'إذا كنت تخطّط للفطور، اسأل متى ينتهي تقديمه.',
  ],
  pools: [
    'Check who can enter, the swimming hours and what the entrance fee covers.',
    'تأكّد من شروط الدخول وأوقات السباحة وما تشمله رسوم الدخول.',
  ],
  hotels: [
    'Confirm check-in and check-out times and whether breakfast is included.',
    'تأكّد من موعدَي الوصول والمغادرة وما إذا كان الفطور مشمولاً.',
  ],
  getaways: [
    'Ask about the minimum stay, guest limit and directions to the property.',
    'اسأل عن الحدّ الأدنى للإقامة وعدد الضيوف المسموح به وطريق الوصول.',
  ],
  nightlife: [
    'Check the programme for your date and ask about entry requirements.',
    'راجع برنامج السهرة في التاريخ الذي تختاره واسأل عن شروط الدخول.',
  ],
  gyms: [
    'Ask whether you can train for a day and which classes need advance booking.',
    'اسأل عن إمكانية التمرين ليوم واحد والحصص التي تتطلّب حجزاً مسبقاً.',
  ],
  activities: [
    'Confirm the meeting point, start time and what to bring.',
    'تأكّد من نقطة اللقاء ووقت البدء وما ينبغي إحضاره.',
  ],
  festivals: [
    'Check the organiser’s latest dates and venue before making travel plans.',
    'راجع آخر المواعيد ومكان إقامة المهرجان مع الجهة المنظّمة قبل التخطيط للرحلة.',
  ],
  'historic-sites': [
    'Check the last admission time and which parts of the site are open.',
    'تأكّد من موعد الدخول الأخير والأقسام المفتوحة للزيارة.',
  ],
  malls: [
    'Check the hours of the shops you plan to visit. They may differ from the centre’s hours.',
    'تأكّد من مواعيد المتاجر التي تريد زيارتها، فقد تختلف عن مواعيد المركز.',
  ],
}

export function VisitNotes({
  locale,
  area,
  areaUrl,
  kind,
  kindUrl,
  localKindUrl,
  bookable,
  name,
  pastEvent,
  kitchenKnown = false,
}: {
  locale: 'en' | 'ar'
  area: string
  areaUrl?: string
  kind?: string
  kindUrl?: string
  localKindUrl?: string
  bookable?: boolean
  name: string
  pastEvent: boolean
  /** The page already says when the kitchen closes, so the tip does not ask it. */
  kitchenKnown?: boolean
}) {
  const ar = locale === 'ar'
  const tip = pastEvent
    ? ar
      ? 'توثّق هذه الصفحة حفلة سابقة في بيروت.'
      : 'This archive entry covers a past concert in Beirut.'
    : kitchenKnown && kind === 'restaurants'
      ? ar
        ? 'اسأل عمّا إذا كان الحجز ضرورياً.'
        : 'Ask whether you need a reservation.'
      : kind && checks[kind]?.[ar ? 1 : 0]
  return (
    <section className="border-ink-100 mt-8 max-w-2xl border-y py-5">
      <h2 className="text-ink-900 font-display text-2xl">{ar ? 'قبل الزيارة' : 'Before you go'}</h2>
      <div className="text-ink-700 mt-3 text-sm leading-relaxed">
        {tip && <p>{tip}</p>}
        {bookable !== undefined && (
          <details className="mb-4 mt-3">
            <summary className="text-ink-900 mb-3 cursor-pointer py-3 font-semibold">
              {ar ? 'هل يمكنني الحجز عبر فاردينيا؟' : 'Can I book through Vardenia?'}
            </summary>
            {bookable ? (
              <a className="vd-text-link" href="#book">
                {ar
                  ? 'أرسل طلب حجز وانتظر تأكيده.'
                  : 'Send a booking request and wait for confirmation.'}
              </a>
            ) : (
              <p>
                {ar ? (
                  'لا يتوفّر الحجز عبر فاردينيا حالياً.'
                ) : (
                  <>
                    Bookings for <bdi>{name}</bdi> aren’t available through Vardenia at the moment.
                  </>
                )}
              </p>
            )}
          </details>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {localKindUrl && kind && (
          <Link className="vd-text-link" href={localKindUrl}>
            {ar
              ? `${subcategoryLabel(kind, locale)} في منطقة ${area}`
              : `${subcategoryLabel(kind, locale)} in the ${area} area`}
          </Link>
        )}
        {areaUrl && (
          <Link className="vd-text-link" href={areaUrl}>
            {ar ? `استكشف منطقة ${area}` : `Explore ${area}`}
          </Link>
        )}
        {kindUrl && kind && (
          <Link className="vd-text-link" href={kindUrl}>
            {ar
              ? `تصفّح فئة ${subcategoryLabel(kind, locale)}`
              : `Browse ${subcategoryLabel(kind, locale).toLowerCase()}`}
          </Link>
        )}
      </div>
    </section>
  )
}
