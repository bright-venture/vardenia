import {
  cancelClosesAtStart,
  cancelDeadline,
  cancelNoticeFor,
  cancelNoticeWording,
  customerMayCancel,
  type BookingStatus,
  type CancelNoticeWording,
} from '@vardenia/core'
import type { Locale } from '@vardenia/i18n'

/**
 * The refusal a guest meets when they try to cancel an accepted booking
 * inside the listing's cancellation notice (Task 7, B10; Task 12b for hotels
 * and guest houses, worded for the property and check-in; the rule is
 * core restaurant-booking `customerMayCancel`, enforced in
 * hooks/guardBookingWrite).
 *
 * Written in the booking's language, like the other refusals a guest reads
 * (lib/availability). Names the notice, so the guest knows why, and says what
 * to do instead. The eight languages after English and Arabic follow each
 * one's own interface wording and have not yet had a native review.
 */

const plural = (locale: string, hours: number) =>
  new Intl.PluralRules(locale).select(hours) as 'zero' | 'one' | 'two' | 'few' | 'many' | 'other'

const REFUSAL: Record<Locale, (hours: number) => string> = {
  en: (h) =>
    `Bookings at this restaurant can be cancelled online until ${h} ${plural('en', h) === 'one' ? 'hour' : 'hours'} before the start. After that, please call the restaurant.`,
  ar: (h) => {
    const span =
      h === 1 ? 'ساعة واحدة' : h === 2 ? 'ساعتين' : h >= 3 && h <= 10 ? `${h} ساعات` : `${h} ساعة`
    return `يمكن إلغاء الحجز في هذا المطعم عبر الإنترنت حتى ${span} قبل موعده. بعد ذلك، يرجى الاتصال بالمطعم.`
  },
  fr: (h) =>
    `Les réservations dans ce restaurant peuvent être annulées en ligne jusqu'à ${h} ${plural('fr', h) === 'one' ? 'heure' : 'heures'} avant le début. Ensuite, merci d'appeler le restaurant.`,
  es: (h) =>
    `Las reservas en este restaurante se pueden cancelar en línea hasta ${h} ${plural('es', h) === 'one' ? 'hora' : 'horas'} antes del inicio. Después, llame al restaurante.`,
  pt: (h) =>
    `As reservas neste restaurante podem ser canceladas online até ${h} ${plural('pt', h) === 'one' ? 'hora' : 'horas'} antes do início. Depois disso, ligue para o restaurante.`,
  ru: (h) => {
    const form = plural('ru', h)
    const word = form === 'one' ? 'час' : form === 'few' || form === 'other' ? 'часа' : 'часов'
    return `Бронирование в этом ресторане можно отменить онлайн не позднее чем за ${h} ${word} до начала. После этого позвоните в ресторан.`
  },
  zh: (h) => `该餐厅的预订最晚可在开始前 ${h} 小时在线取消。之后请致电餐厅。`,
  hi: (h) =>
    `इस रेस्तरां की बुकिंग शुरू होने से ${h} घंटे पहले तक ऑनलाइन रद्द की जा सकती है। उसके बाद, कृपया रेस्तरां को फ़ोन करें।`,
  bn: (h) =>
    `এই রেস্তোরাঁর বুকিং শুরুর ${h} ঘণ্টা আগে পর্যন্ত অনলাইনে বাতিল করা যায়। এরপর অনুগ্রহ করে রেস্তোরাঁয় ফোন করুন।`,
  ur: (h) =>
    `اس ریستوراں کی بکنگ شروع ہونے سے ${h} گھنٹے پہلے تک آن لائن منسوخ کی جا سکتی ہے۔ اس کے بعد، براہ کرم ریستوراں کو فون کریں۔`,
}

/** The same refusal at a nightlife venue (23 December 2026). Needs a native review after English. */
const REFUSAL_VENUE: Record<Locale, (hours: number) => string> = {
  en: (h) =>
    `Bookings at this venue can be cancelled online until ${h} ${plural('en', h) === 'one' ? 'hour' : 'hours'} before the start. After that, please call the venue.`,
  ar: (h) => {
    const span =
      h === 1 ? 'ساعة واحدة' : h === 2 ? 'ساعتين' : h >= 3 && h <= 10 ? `${h} ساعات` : `${h} ساعة`
    return `يمكن إلغاء الحجز في هذا المكان عبر الإنترنت حتى ${span} قبل موعده. بعد ذلك، يرجى الاتصال بالمكان.`
  },
  fr: (h) =>
    `Les réservations dans cet établissement peuvent être annulées en ligne jusqu'à ${h} ${plural('fr', h) === 'one' ? 'heure' : 'heures'} avant le début. Ensuite, merci d'appeler l'établissement.`,
  es: (h) =>
    `Las reservas en este local se pueden cancelar en línea hasta ${h} ${plural('es', h) === 'one' ? 'hora' : 'horas'} antes del inicio. Después, llame al local.`,
  pt: (h) =>
    `As reservas neste local podem ser canceladas online até ${h} ${plural('pt', h) === 'one' ? 'hora' : 'horas'} antes do início. Depois disso, ligue para o local.`,
  ru: (h) => {
    const form = plural('ru', h)
    const word = form === 'one' ? 'час' : form === 'few' || form === 'other' ? 'часа' : 'часов'
    return `Бронирование в этом заведении можно отменить онлайн не позднее чем за ${h} ${word} до начала. После этого позвоните в заведение.`
  },
  zh: (h) => `该场所的预订最晚可在开始前 ${h} 小时在线取消。之后请致电该场所。`,
  hi: (h) =>
    `इस वेन्यू की बुकिंग शुरू होने से ${h} घंटे पहले तक ऑनलाइन रद्द की जा सकती है। उसके बाद, कृपया वेन्यू को फ़ोन करें।`,
  bn: (h) =>
    `এই ভেন্যুর বুকিং শুরুর ${h} ঘণ্টা আগে পর্যন্ত অনলাইনে বাতিল করা যায়। এরপর অনুগ্রহ করে ভেন্যুতে ফোন করুন।`,
  ur: (h) =>
    `اس وینیو کی بکنگ شروع ہونے سے ${h} گھنٹے پہلے تک آن لائن منسوخ کی جا سکتی ہے۔ اس کے بعد، براہ کرم وینیو کو فون کریں۔`,
}

/**
 * The same refusal for a hotel room or a guest-house stay (Task 12b): counted
 * from check-in, and "contact the property" rather than "call the
 * restaurant". Every language but English needs a native review.
 */
const REFUSAL_STAY: Record<Locale, (hours: number) => string> = {
  en: (h) =>
    `Bookings at this property can be cancelled online until ${h} ${plural('en', h) === 'one' ? 'hour' : 'hours'} before check-in. After that, please contact the property.`,
  ar: (h) => {
    const span =
      h === 1 ? 'ساعة واحدة' : h === 2 ? 'ساعتين' : h >= 3 && h <= 10 ? `${h} ساعات` : `${h} ساعة`
    return `يمكن إلغاء الحجز في هذا المكان عبر الإنترنت حتى ${span} قبل موعد الوصول. بعد ذلك، يرجى التواصل مع مكان الإقامة.`
  },
  fr: (h) =>
    `Les réservations dans cet établissement peuvent être annulées en ligne jusqu'à ${h} ${plural('fr', h) === 'one' ? 'heure' : 'heures'} avant l'arrivée. Ensuite, merci de contacter l'établissement.`,
  es: (h) =>
    `Las reservas en este alojamiento se pueden cancelar en línea hasta ${h} ${plural('es', h) === 'one' ? 'hora' : 'horas'} antes del check-in. Después, contacta con el alojamiento.`,
  pt: (h) =>
    `As reservas neste alojamento podem ser canceladas online até ${h} ${plural('pt', h) === 'one' ? 'hora' : 'horas'} antes do check-in. Depois disso, contacte o alojamento.`,
  ru: (h) => {
    const form = plural('ru', h)
    const word = form === 'one' ? 'час' : form === 'few' || form === 'other' ? 'часа' : 'часов'
    return `Бронирование в этом объекте можно отменить онлайн не позднее чем за ${h} ${word} до заезда. После этого свяжитесь с объектом размещения.`
  },
  zh: (h) => `该住宿的预订最晚可在入住前 ${h} 小时在线取消。之后请联系住宿方。`,
  hi: (h) =>
    `इस प्रॉपर्टी की बुकिंग चेक-इन से ${h} घंटे पहले तक ऑनलाइन रद्द की जा सकती है। उसके बाद, कृपया प्रॉपर्टी से संपर्क करें।`,
  bn: (h) =>
    `এই প্রপার্টির বুকিং চেক-ইনের ${h} ঘণ্টা আগে পর্যন্ত অনলাইনে বাতিল করা যায়। এরপর অনুগ্রহ করে প্রপার্টির সঙ্গে যোগাযোগ করুন।`,
  ur: (h) =>
    `اس پراپرٹی کی بکنگ چیک اِن سے ${h} گھنٹے پہلے تک آن لائن منسوخ کی جا سکتی ہے۔ اس کے بعد، براہ کرم پراپرٹی سے رابطہ کریں۔`,
}

/** The refusal in `locale`, English for anything unrecognised. */
export function cancelNoticeRefusal(
  hours: number,
  locale: unknown,
  wording: CancelNoticeWording = 'restaurant',
): string {
  const table = { restaurant: REFUSAL, venue: REFUSAL_VENUE, stay: REFUSAL_STAY }[wording]
  const say = table[(typeof locale === 'string' ? locale : 'en') as Locale] ?? table.en
  return say(hours)
}

/**
 * Whether the guest may cancel this booking now, and until when they may
 * cancel it for free, for the account page (Task 7). `booking.business` is
 * the listing as read with the booking (depth 1); its current notice applies.
 * A listing the reader cannot see (an id only) gives no notice: the button
 * then shows as before and the guard, which reads the listing itself, still
 * applies the rule. `deadline` is null when there is no notice, for a
 * pending request (the notice does not bind it), or nothing left to cancel.
 */
export function bookingCancelState(
  booking: {
    status?: string | null
    start: string
    end: string
    rooms?: unknown
    business?: unknown
  },
  now: Date,
): {
  mayCancel: boolean
  deadline: Date | null
  /** The deadline is behind us: the page says it ended, not "until" (9 December 2026). */
  deadlinePassed: boolean
  /** The listing's notice in hours, so the page can state the rule; null without one. */
  noticeHours: number | null
  wording: CancelNoticeWording
} {
  const listing =
    typeof booking.business === 'object' && booking.business !== null
      ? (booking.business as {
          subcategories?: string[] | null
          booking?: { cancellationNoticeHours?: unknown } | null
        })
      : null
  const noticeHours = listing
    ? cancelNoticeFor({
        subcategories: listing.subcategories,
        noticeHours: listing.booking?.cancellationNoticeHours,
      })
    : null
  const kind = {
    subcategories: listing?.subcategories,
    roomBooking: Array.isArray(booking.rooms) && booking.rooms.length > 0,
  }
  const wording = cancelNoticeWording(kind)
  // A nightlife table closes at its start even when the venue set no notice.
  const closesAtStart = cancelClosesAtStart(kind)
  const status = (booking.status ?? 'pending') as BookingStatus
  const start = new Date(booking.start)
  const end = new Date(booking.end)
  // No notice: exactly as before, left to availableActions and `ended`.
  const mayCancel =
    (noticeHours === null && !closesAtStart) ||
    customerMayCancel({ status, start, end, noticeHours, closesAtStart, now })
  // Stated for accepted bookings only: the notice does not bind a request.
  const open = status === 'confirmed' && end.getTime() > now.getTime()
  const deadline = open
    ? (cancelDeadline(start, noticeHours) ?? (closesAtStart ? start : null))
    : null
  const deadlinePassed = deadline !== null && deadline.getTime() <= now.getTime()
  return { mayCancel, deadline, deadlinePassed, noticeHours, wording }
}
