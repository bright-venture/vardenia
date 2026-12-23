import type { Payload } from 'payload'
import {
  formatUsd,
  type BookingStatus,
  type CancelNoticeWording,
  type DurationMode,
} from '@vardenia/core'
import type { Locale } from '@vardenia/i18n'
import { dateLocale } from './beirut'
import { reportError } from './report'
import { siteOrigin } from './auth-email'
import { renderSimpleEmail } from './magazine-email'

/**
 * The confirmation a customer receives.
 *
 * Often the first email anyone gets from Vardenia, which makes it the message
 * that decides whether the next one lands in an inbox. Two things follow from
 * that, and both are about looking like real mail rather than like a template:
 *
 *  - **A plain-text part as well as HTML.** An HTML-only message with a link in
 *    it scores badly with every filter, and the text part is what a watch or a
 *    screen reader renders.
 *  - **No link at all in the body.** There is nothing for the customer to click
 *    yet - no booking management page exists - and a message whose only content
 *    is a URL is the shape of phishing. The reference is the payload here.
 *
 * Written in the customer's language, right-to-left when that is Arabic or Urdu.
 */

export interface BookingConfirmationArgs {
  payload: Payload
  to: string
  name: string
  reference: string
  status: BookingStatus
  start: Date
  end: Date
  partySize: number
  locale: Locale
  /** For a hotel booking: "2 × Deluxe Twin". */
  roomType?: string
  /** The quoted total in USD, when the booking stored a price (Task 7). */
  total?: number
  /**
   * A restaurant's cancellation notice (restaurant booking Task 7, B10): the
   * last instant the guest may cancel for free, start minus the listing's
   * notice. Stated on a confirmed booking only; absent when there is none.
   */
  cancelUntil?: Date
  /**
   * How the cut-off is worded (Task 12b): 'restaurant' (the default, as
   * before), 'venue' for a nightlife table or 'stay' for a hotel room or
   * guest-house stay. See CANCEL_UNTIL_VENUE and CANCEL_UNTIL_STAY.
   */
  cancelWording?: CancelNoticeWording
  /**
   * A restaurant table's duration tag (PRD B3, final review): '2h' or 'open'.
   * Stated on a confirmed booking only; absent for every other kind of place.
   */
  heldFor?: DurationMode
  /** A guest house request (10 December 2026): hours the owner has to answer. */
  answerWithinHours?: number
  /** The listing's name, shown as the place and in a request's first sentence. */
  businessName?: string
  /** The clock the cut-off is compared with; now unless a test fixes it. */
  now?: Date
}

/** The total row, when a price was quoted (hotels and guest houses, Task 7). */
const TOTAL_LABEL: Record<Locale, string> = {
  en: 'Total',
  ar: 'الإجمالي',
  fr: 'Total',
  es: 'Total',
  pt: 'Total',
  ru: 'Итого',
  zh: '总价',
  hi: 'कुल',
  bn: 'মোট',
  ur: 'کل',
}

const hasTotal = (total: number | undefined): total is number =>
  typeof total === 'number' && Number.isFinite(total)

/** The rooms row in a guest's email (hotel bookings with room types). */
const ROOMS_LABEL: Record<Locale, string> = {
  en: 'Rooms',
  ar: 'الغرف',
  fr: 'Chambres',
  es: 'Habitaciones',
  pt: 'Quartos',
  ru: 'Номера',
  zh: '客房',
  hi: 'कमरे',
  bn: 'রুম',
  ur: 'کمرے',
}

/**
 * The cancellation notice line (restaurant booking Task 7, B10). `{time}` is
 * the cut-off in Beirut, with its day (formatWhen): a notice of a day or more
 * falls on another day. Not yet natively reviewed after English and Arabic.
 */
const CANCEL_UNTIL: Record<Locale, string> = {
  en: 'Free cancellation until {time}; after that, please call the restaurant.',
  ar: 'إلغاء مجاني حتى {time}؛ بعد ذلك، يرجى الاتصال بالمطعم.',
  fr: "Annulation gratuite jusqu'au {time} ; ensuite, merci d'appeler le restaurant.",
  es: 'Cancelación gratuita hasta el {time}; después, llama al restaurante.',
  pt: 'Cancelamento grátis até {time}; depois disso, ligue para o restaurante.',
  ru: 'Бесплатная отмена до {time}; после этого позвоните в ресторан.',
  zh: '{time} 之前可免费取消；之后请致电餐厅。',
  hi: '{time} तक मुफ़्त रद्दीकरण; उसके बाद, कृपया रेस्तरां को फ़ोन करें।',
  bn: '{time} পর্যন্ত বিনামূল্যে বাতিল; এরপর অনুগ্রহ করে রেস্তোরাঁয় ফোন করুন।',
  ur: '{time} تک مفت منسوخی؛ اس کے بعد، براہ کرم ریستوراں کو فون کریں۔',
}

/** The same at a nightlife venue (23 December 2026). Needs a native review after English. */
const CANCEL_UNTIL_VENUE: Record<Locale, string> = {
  en: 'Free cancellation until {time}; after that, please call the venue.',
  ar: 'إلغاء مجاني حتى {time}؛ بعد ذلك، يرجى الاتصال بالمكان.',
  fr: "Annulation gratuite jusqu'au {time} ; ensuite, merci d'appeler l'établissement.",
  es: 'Cancelación gratuita hasta el {time}; después, llama al local.',
  pt: 'Cancelamento grátis até {time}; depois disso, ligue para o local.',
  ru: 'Бесплатная отмена до {time}; после этого позвоните в заведение.',
  zh: '{time} 之前可免费取消；之后请致电该场所。',
  hi: '{time} तक मुफ़्त रद्दीकरण; उसके बाद, कृपया वेन्यू को फ़ोन करें।',
  bn: '{time} পর্যন্ত বিনামূল্যে বাতিল; এরপর অনুগ্রহ করে ভেন্যুতে ফোন করুন।',
  ur: '{time} تک مفت منسوخی؛ اس کے بعد، براہ کرم وینیو کو فون کریں۔',
}

/**
 * The same cut-off for a hotel room or guest-house stay (Task 12b). Says
 * "cancel online", not "free cancellation": a room rate may be sold as
 * non-refundable, and this line is about the online cancel, not money. Every
 * language but English needs a native review.
 */
const CANCEL_UNTIL_STAY: Record<Locale, string> = {
  en: 'You can cancel online until {time}; after that, please contact the property.',
  ar: 'يمكنك الإلغاء عبر الإنترنت حتى {time}؛ بعد ذلك، يرجى التواصل مع مكان الإقامة.',
  fr: "Annulation en ligne possible jusqu'au {time} ; ensuite, merci de contacter l'établissement.",
  es: 'Puedes cancelar en línea hasta el {time}; después, contacta con el alojamiento.',
  pt: 'Pode cancelar online até {time}; depois disso, contacte o alojamento.',
  ru: 'Отменить онлайн можно до {time}; после этого свяжитесь с объектом размещения.',
  zh: '{time} 之前可在线取消；之后请联系住宿方。',
  hi: '{time} तक ऑनलाइन रद्द कर सकते हैं; उसके बाद, कृपया प्रॉपर्टी से संपर्क करें।',
  bn: '{time} পর্যন্ত অনলাইনে বাতিল করা যায়; এরপর অনুগ্রহ করে প্রপার্টির সঙ্গে যোগাযোগ করুন।',
  ur: '{time} تک آن لائن منسوخ کر سکتے ہیں؛ اس کے بعد، براہ کرم پراپرٹی سے رابطہ کریں۔',
}

/**
 * A cut-off already passed when the email is written (final review): the
 * venue accepted late, or a booking was made inside its notice. Never "free
 * cancellation until" a time already gone. Every language but English needs a
 * native review.
 */
const CANCEL_CLOSED: Record<Locale, string> = {
  en: 'Online cancellation has closed for this booking; to cancel, please call the restaurant.',
  ar: 'انتهت مهلة الإلغاء عبر الإنترنت لهذا الحجز؛ للإلغاء، يرجى الاتصال بالمطعم.',
  fr: "L'annulation en ligne n'est plus possible pour cette réservation ; pour annuler, merci d'appeler le restaurant.",
  es: 'La cancelación en línea ya no está disponible para esta reserva; para cancelar, llama al restaurante.',
  pt: 'O cancelamento online já não está disponível para esta reserva; para cancelar, ligue para o restaurante.',
  ru: 'Онлайн-отмена этой брони уже недоступна; чтобы отменить, позвоните в ресторан.',
  zh: '此预订的在线取消已截止；如需取消，请致电餐厅。',
  hi: 'इस बुकिंग के लिए ऑनलाइन रद्दीकरण बंद हो चुका है; रद्द करने के लिए, कृपया रेस्तरां को फ़ोन करें।',
  bn: 'এই বুকিংয়ের অনলাইন বাতিলের সময় শেষ হয়েছে; বাতিল করতে অনুগ্রহ করে রেস্তোরাঁয় ফোন করুন।',
  ur: 'اس بکنگ کے لیے آن لائن منسوخی بند ہو چکی ہے؛ منسوخ کرنے کے لیے، براہ کرم ریستوراں کو فون کریں۔',
}

/** The same at a nightlife venue. */
const CANCEL_CLOSED_VENUE: Record<Locale, string> = {
  en: 'Online cancellation has closed for this booking; to cancel, please call the venue.',
  ar: 'انتهت مهلة الإلغاء عبر الإنترنت لهذا الحجز؛ للإلغاء، يرجى الاتصال بالمكان.',
  fr: "L'annulation en ligne n'est plus possible pour cette réservation ; pour annuler, merci d'appeler l'établissement.",
  es: 'La cancelación en línea ya no está disponible para esta reserva; para cancelar, llama al local.',
  pt: 'O cancelamento online já não está disponível para esta reserva; para cancelar, ligue para o local.',
  ru: 'Онлайн-отмена этой брони уже недоступна; чтобы отменить, позвоните в заведение.',
  zh: '此预订的在线取消已截止；如需取消，请致电该场所。',
  hi: 'इस बुकिंग के लिए ऑनलाइन रद्दीकरण बंद हो चुका है; रद्द करने के लिए, कृपया वेन्यू को फ़ोन करें।',
  bn: 'এই বুকিংয়ের অনলাইন বাতিলের সময় শেষ হয়েছে; বাতিল করতে অনুগ্রহ করে ভেন্যুতে ফোন করুন।',
  ur: 'اس بکنگ کے لیے آن لائن منسوخی بند ہو چکی ہے؛ منسوخ کرنے کے لیے، براہ کرم وینیو کو فون کریں۔',
}

/** The same for a hotel room or guest-house stay. Never says "free". */
const CANCEL_CLOSED_STAY: Record<Locale, string> = {
  en: 'Online cancellation has closed for this booking; to cancel, please contact the property.',
  ar: 'انتهت مهلة الإلغاء عبر الإنترنت لهذا الحجز؛ للإلغاء، يرجى التواصل مع مكان الإقامة.',
  fr: "L'annulation en ligne n'est plus possible pour cette réservation ; pour annuler, merci de contacter l'établissement.",
  es: 'La cancelación en línea ya no está disponible para esta reserva; para cancelar, contacta con el alojamiento.',
  pt: 'O cancelamento online já não está disponível para esta reserva; para cancelar, contacte o alojamento.',
  ru: 'Онлайн-отмена этой брони уже недоступна; чтобы отменить, свяжитесь с объектом размещения.',
  zh: '此预订的在线取消已截止；如需取消，请联系住宿方。',
  hi: 'इस बुकिंग के लिए ऑनलाइन रद्दीकरण बंद हो चुका है; रद्द करने के लिए, कृपया प्रॉपर्टी से संपर्क करें।',
  bn: 'এই বুকিংয়ের অনলাইন বাতিলের সময় শেষ হয়েছে; বাতিল করতে অনুগ্রহ করে প্রপার্টির সঙ্গে যোগাযোগ করুন।',
  ur: 'اس بکنگ کے لیے آن لائن منسوخی بند ہو چکی ہے؛ منسوخ کرنے کے لیے، براہ کرم پراپرٹی سے رابطہ کریں۔',
}

/**
 * A restaurant table's duration tag (PRD B3, final review), as on the booking
 * form (messages booking.heldFor2h / heldForOpen). Every language but English
 * needs a native review.
 */
const HELD_FOR: Record<DurationMode, Record<Locale, string>> = {
  '2h': {
    en: 'Your table is held for 2 hours.',
    ar: 'تُحجز طاولتك لمدة ساعتين.',
    fr: 'Votre table vous est réservée pendant 2 heures.',
    es: 'Tu mesa queda reservada durante 2 horas.',
    pt: 'A sua mesa fica reservada durante 2 horas.',
    ru: 'Столик закреплён за вами на 2 часа.',
    zh: '您的餐桌保留 2 小时。',
    hi: 'आपकी टेबल 2 घंटे के लिए रखी जाती है।',
    bn: 'আপনার টেবিল ২ ঘণ্টার জন্য রাখা হয়।',
    ur: 'آپ کی میز 2 گھنٹے کے لیے رکھی جاتی ہے۔',
  },
  open: {
    en: 'Open booking: your table is yours until the restaurant closes.',
    ar: 'حجز مفتوح: الطاولة لك حتى إغلاق المطعم.',
    fr: "Réservation ouverte : la table est à vous jusqu'à la fermeture du restaurant.",
    es: 'Reserva abierta: la mesa es tuya hasta que cierre el restaurante.',
    pt: 'Reserva aberta: a mesa é sua até o restaurante fechar.',
    ru: 'Открытая бронь: столик ваш до закрытия ресторана.',
    zh: '开放式预订：餐桌一直为您保留到餐厅打烊。',
    hi: 'ओपन बुकिंग: रेस्तरां बंद होने तक टेबल आपकी है।',
    bn: 'ওপেন বুকিং: রেস্তোরাঁ বন্ধ হওয়া পর্যন্ত টেবিলটি আপনার।',
    ur: 'اوپن بکنگ: ریستوراں بند ہونے تک میز آپ کی ہے۔',
  },
}

/** An open table at a nightlife venue (23 December 2026). Needs a native review after English. */
const HELD_OPEN_VENUE: Record<Locale, string> = {
  en: 'Open booking: your table is yours until the venue closes.',
  ar: 'حجز مفتوح: الطاولة لك حتى إغلاق المكان.',
  fr: "Réservation ouverte : la table est à vous jusqu'à la fermeture de l'établissement.",
  es: 'Reserva abierta: la mesa es tuya hasta que cierre el local.',
  pt: 'Reserva aberta: a mesa é sua até o local fechar.',
  ru: 'Открытая бронь: столик ваш до закрытия заведения.',
  zh: '开放式预订：餐桌一直为您保留到店家打烊。',
  hi: 'ओपन बुकिंग: वेन्यू बंद होने तक टेबल आपकी है।',
  bn: 'ওপেন বুকিং: ভেন্যু বন্ধ হওয়া পর্যন্ত টেবিলটি আপনার।',
  ur: 'اوپن بکنگ: وینیو بند ہونے تک میز آپ کی ہے۔',
}

/** A table booked less than two hours before closing (22 December 2026): held until then. */
const HELD_UNTIL: Record<Locale, string> = {
  en: 'Your table is held until {time}, when the place closes.',
  ar: 'تُحجز طاولتك حتى {time}، موعد إغلاق المكان.',
  fr: "Votre table vous est réservée jusqu'à {time}, heure de fermeture.",
  es: 'Tu mesa queda reservada hasta las {time}, hora de cierre.',
  pt: 'A sua mesa fica reservada até às {time}, hora de fecho.',
  ru: 'Столик закреплён за вами до {time}, до закрытия.',
  zh: '您的餐桌保留至 {time} 打烊时。',
  hi: 'आपकी टेबल {time} बजे, बंद होने के समय तक रखी जाती है।',
  bn: 'আপনার টেবিল {time} পর্যন্ত, বন্ধ হওয়ার সময় অবধি রাখা হয়।',
  ur: 'آپ کی میز {time} بجے، بند ہونے کے وقت تک رکھی جاتی ہے۔',
}

const TWO_HOURS_MS = 2 * 60 * 60 * 1000

const BEIRUT = 'Asia/Beirut'

/** The Beirut calendar date, YYYY-MM-DD. */
const beirutDay = (date: Date) => date.toLocaleDateString('en-CA', { timeZone: BEIRUT })

/**
 * Formatted in Beirut, always.
 *
 * The instant is stored in UTC and the customer is standing in Lebanon. A
 * confirmation that says 17:00 for a 20:00 table is worse than no confirmation:
 * it is wrong in a way the reader has no way to detect.
 */
export function formatWhen(date: Date, locale: Locale): string {
  // The language's own tag, from lib/beirut. Native digits, as the Arabic
  // email always had - this is the customer's own confirmation.
  return new Intl.DateTimeFormat(dateLocale(locale), {
    timeZone: BEIRUT,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

function formatTime(date: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(dateLocale(locale), {
    timeZone: BEIRUT,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

/** A day without a time, in Beirut: "Monday 21 December". */
function formatDay(date: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(dateLocale(locale), {
    timeZone: BEIRUT,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date)
}

/**
 * A stay rather than a sitting (10 December 2026): it ends on a later Beirut
 * day and lasts at least 18 hours. A hotel or guest house stay runs from 15:00
 * to 11:00 the next morning at the shortest; a restaurant table, even an open
 * one past midnight, never lasts that long.
 */
const STAY_MIN_MS = 18 * 60 * 60 * 1000
function stayNightsOf(start: Date, end: Date): number | null {
  if (end.getTime() - start.getTime() < STAY_MIN_MS) return null
  const nights = Math.round(
    (Date.parse(`${beirutDay(end)}T00:00:00Z`) - Date.parse(`${beirutDay(start)}T00:00:00Z`)) /
      86_400_000,
  )
  return nights >= 1 ? nights : null
}

/** The rows a stay shows instead of "When" and "Until" (10 December 2026). */
const STAY_LABELS: Record<
  Locale,
  { place: string; checkIn: string; checkOut: string; nights: string }
> = {
  en: { place: 'Place', checkIn: 'Check-in', checkOut: 'Check-out', nights: 'Nights' },
  ar: {
    place: 'المكان',
    checkIn: 'تسجيل الوصول',
    checkOut: 'تسجيل المغادرة',
    nights: 'عدد الليالي',
  },
  fr: { place: 'Lieu', checkIn: 'Arrivée', checkOut: 'Départ', nights: 'Nuits' },
  es: { place: 'Lugar', checkIn: 'Entrada', checkOut: 'Salida', nights: 'Noches' },
  pt: { place: 'Local', checkIn: 'Check-in', checkOut: 'Check-out', nights: 'Noites' },
  ru: { place: 'Место', checkIn: 'Заезд', checkOut: 'Выезд', nights: 'Ночей' },
  zh: { place: '地点', checkIn: '入住', checkOut: '退房', nights: '晚数' },
  hi: { place: 'जगह', checkIn: 'चेक-इन', checkOut: 'चेक-आउट', nights: 'रातें' },
  bn: { place: 'স্থান', checkIn: 'চেক-ইন', checkOut: 'চেক-আউট', nights: 'রাত' },
  ur: { place: 'جگہ', checkIn: 'چیک اِن', checkOut: 'چیک آؤٹ', nights: 'راتیں' },
}

/** "from 15:00" and "by 11:00", after the day. */
const STAY_TIMES: Record<Locale, { from: string; by: string }> = {
  en: { from: 'from {time}', by: 'by {time}' },
  ar: { from: 'من الساعة {time}', by: 'حتى الساعة {time}' },
  fr: { from: 'à partir de {time}', by: 'avant {time}' },
  es: { from: 'desde las {time}', by: 'hasta las {time}' },
  pt: { from: 'a partir das {time}', by: 'até às {time}' },
  ru: { from: 'с {time}', by: 'до {time}' },
  zh: { from: '{time} 起', by: '{time} 前' },
  hi: { from: '{time} से', by: '{time} तक' },
  bn: { from: '{time} থেকে', by: '{time} এর মধ্যে' },
  ur: { from: '{time} سے', by: '{time} تک' },
}

/** A request's first sentence naming the place (10 December 2026). */
const PENDING_INTRO_NAMED: Record<Locale, string> = {
  en: 'We have passed your request to {business} and will write again as soon as they confirm. Nothing is reserved yet.',
  ar: 'أرسلنا طلبك إلى {business} وسنعاود الكتابة إليك فور تأكيده. لم يتم حجز أي شيء بعد.',
  fr: "Nous avons transmis votre demande à {business} et vous écrirons dès la confirmation. Rien n'est encore réservé.",
  es: 'Hemos enviado tu solicitud a {business} y te escribiremos en cuanto la confirme. Todavía no hay nada reservado.',
  pt: 'Enviámos o seu pedido a {business} e voltaremos a escrever assim que for confirmado. Ainda nada está reservado.',
  ru: 'Мы передали ваш запрос в {business} и напишем, как только его подтвердят. Пока ничего не забронировано.',
  zh: '我们已将您的请求转给 {business}，对方确认后会再次写信给您。目前尚未为您预留任何内容。',
  hi: 'हमने आपका अनुरोध {business} को भेज दिया है और पुष्टि होते ही फिर लिखेंगे। अभी कुछ भी आरक्षित नहीं है।',
  bn: 'আমরা আপনার অনুরোধ {business}-এ পাঠিয়েছি এবং নিশ্চিত হলেই আবার লিখব। এখনও কিছু সংরক্ষিত হয়নি।',
  ur: 'ہم نے آپ کی درخواست {business} کو بھیج دی ہے اور تصدیق ہوتے ہی دوبارہ لکھیں گے۔ ابھی کچھ بھی محفوظ نہیں ہوا۔',
}

interface Copy {
  subject: string
  heading: string
  intro: string
  whenLabel: string
  untilLabel: string
  partyLabel: string
  referenceLabel: string
  closing: string
}

/*
 * Every UI language. These were English and Arabic only, and every caller
 * narrowed the booking's language to one of the two, so a customer who booked
 * in French was written to in English about their French booking. The record
 * types now refuse a language missing from any table here. The eight newer
 * languages follow each one's own interface wording and have not yet had a
 * native review - see lib/pages for the same note.
 */
const COPY: Record<Locale, Record<'confirmed' | 'pending', Copy>> = {
  en: {
    confirmed: {
      subject: 'Your booking is confirmed',
      heading: 'Booking confirmed',
      intro: 'Your table is booked. Please quote this reference if you need to change anything.',
      whenLabel: 'When',
      untilLabel: 'Until',
      partyLabel: 'People',
      referenceLabel: 'Reference',
      closing: 'We look forward to seeing you.',
    },
    pending: {
      subject: 'We have your booking request',
      heading: 'Booking requested',
      intro:
        'We have passed your request to the business and will write again as soon as they confirm. Nothing is reserved yet.',
      whenLabel: 'Requested for',
      untilLabel: 'Until',
      partyLabel: 'People',
      referenceLabel: 'Reference',
      closing: 'We will be in touch shortly.',
    },
  },
  ar: {
    confirmed: {
      subject: 'تم تأكيد حجزك',
      heading: 'تم تأكيد الحجز',
      intro: 'تم تأكيد حجزك. يرجى ذكر هذا الرقم عند الحاجة إلى أي تعديل.',
      whenLabel: 'الموعد',
      untilLabel: 'حتى',
      partyLabel: 'عدد الأشخاص',
      referenceLabel: 'رقم الحجز',
      closing: 'نتطلع إلى استقبالك.',
    },
    pending: {
      subject: 'وصلنا طلب حجزك',
      heading: 'تم استلام طلب الحجز',
      intro: 'أرسلنا طلبك إلى المكان وسنعاود الكتابة إليك فور تأكيده. لم يتم حجز أي شيء بعد.',
      whenLabel: 'الموعد المطلوب',
      untilLabel: 'حتى',
      partyLabel: 'عدد الأشخاص',
      referenceLabel: 'رقم الحجز',
      closing: 'سنتواصل معك قريبًا.',
    },
  },
  fr: {
    confirmed: {
      subject: 'Votre réservation est confirmée',
      heading: 'Réservation confirmée',
      intro:
        'Votre table est réservée. Indiquez cette référence si vous devez modifier quoi que ce soit.',
      whenLabel: 'Quand',
      untilLabel: "Jusqu'à",
      partyLabel: 'Personnes',
      referenceLabel: 'Référence',
      closing: 'Nous avons hâte de vous accueillir.',
    },
    pending: {
      subject: 'Nous avons reçu votre demande de réservation',
      heading: 'Réservation demandée',
      intro:
        "Nous avons transmis votre demande à l'établissement et vous écrirons dès qu'il aura confirmé. Rien n'est encore réservé.",
      whenLabel: 'Demandée pour',
      untilLabel: "Jusqu'à",
      partyLabel: 'Personnes',
      referenceLabel: 'Référence',
      closing: 'Nous revenons vers vous très vite.',
    },
  },
  es: {
    confirmed: {
      subject: 'Tu reserva está confirmada',
      heading: 'Reserva confirmada',
      intro: 'Tu mesa está reservada. Indica esta referencia si necesitas cambiar algo.',
      whenLabel: 'Cuándo',
      untilLabel: 'Hasta',
      partyLabel: 'Personas',
      referenceLabel: 'Referencia',
      closing: 'Te esperamos con ganas.',
    },
    pending: {
      subject: 'Hemos recibido tu solicitud de reserva',
      heading: 'Reserva solicitada',
      intro:
        'Hemos enviado tu solicitud al local y te escribiremos en cuanto la confirmen. Todavía no hay nada reservado.',
      whenLabel: 'Solicitada para',
      untilLabel: 'Hasta',
      partyLabel: 'Personas',
      referenceLabel: 'Referencia',
      closing: 'Te escribiremos en breve.',
    },
  },
  pt: {
    confirmed: {
      subject: 'Sua reserva está confirmada',
      heading: 'Reserva confirmada',
      intro: 'Sua mesa está reservada. Informe esta referência se precisar mudar alguma coisa.',
      whenLabel: 'Quando',
      untilLabel: 'Até',
      partyLabel: 'Pessoas',
      referenceLabel: 'Referência',
      closing: 'Esperamos por você.',
    },
    pending: {
      subject: 'Recebemos seu pedido de reserva',
      heading: 'Reserva solicitada',
      intro:
        'Enviamos seu pedido ao estabelecimento e voltaremos a escrever assim que ele confirmar. Nada está reservado ainda.',
      whenLabel: 'Solicitada para',
      untilLabel: 'Até',
      partyLabel: 'Pessoas',
      referenceLabel: 'Referência',
      closing: 'Entraremos em contato em breve.',
    },
  },
  ru: {
    confirmed: {
      subject: 'Ваше бронирование подтверждено',
      heading: 'Бронирование подтверждено',
      intro: 'Ваш столик забронирован. Если нужно что-то изменить, укажите этот номер.',
      whenLabel: 'Когда',
      untilLabel: 'До',
      partyLabel: 'Гостей',
      referenceLabel: 'Номер брони',
      closing: 'Будем рады вас видеть.',
    },
    pending: {
      subject: 'Мы получили ваш запрос на бронирование',
      heading: 'Запрос отправлен',
      intro:
        'Мы передали ваш запрос заведению и напишем снова, как только оно подтвердит. Пока ничего не забронировано.',
      whenLabel: 'Запрошено на',
      untilLabel: 'До',
      partyLabel: 'Гостей',
      referenceLabel: 'Номер брони',
      closing: 'Скоро свяжемся с вами.',
    },
  },
  zh: {
    confirmed: {
      subject: '您的预订已确认',
      heading: '预订已确认',
      intro: '您的餐位已订好。如需更改，请提供此预订编号。',
      whenLabel: '时间',
      untilLabel: '结束',
      partyLabel: '人数',
      referenceLabel: '预订编号',
      closing: '期待您的光临。',
    },
    pending: {
      subject: '我们已收到您的预订请求',
      heading: '已提交预订请求',
      intro: '我们已将您的请求转给商户，商户确认后会再次写信给您。目前尚未为您预留任何餐位。',
      whenLabel: '请求时间',
      untilLabel: '结束',
      partyLabel: '人数',
      referenceLabel: '预订编号',
      closing: '我们会尽快与您联系。',
    },
  },
  hi: {
    confirmed: {
      subject: 'आपकी बुकिंग पक्की हो गई है',
      heading: 'बुकिंग पक्की',
      intro: 'आपकी मेज़ बुक हो गई है। कुछ भी बदलना हो तो यह रेफ़रेंस नंबर बताएँ।',
      whenLabel: 'कब',
      untilLabel: 'समाप्ति',
      partyLabel: 'मेहमान',
      referenceLabel: 'रेफ़रेंस',
      closing: 'आपका इंतज़ार रहेगा।',
    },
    pending: {
      subject: 'हमें आपका बुकिंग अनुरोध मिल गया है',
      heading: 'बुकिंग का अनुरोध भेजा गया',
      intro:
        'हमने आपका अनुरोध उस जगह तक पहुँचा दिया है और उनकी पुष्टि होते ही फिर लिखेंगे। अभी कुछ भी बुक नहीं हुआ है।',
      whenLabel: 'अनुरोधित समय',
      untilLabel: 'समाप्ति',
      partyLabel: 'मेहमान',
      referenceLabel: 'रेफ़रेंस',
      closing: 'हम जल्द ही संपर्क करेंगे।',
    },
  },
  bn: {
    confirmed: {
      subject: 'আপনার বুকিং নিশ্চিত হয়েছে',
      heading: 'বুকিং নিশ্চিত',
      intro: 'আপনার টেবিল বুক করা হয়েছে। কিছু পরিবর্তন করতে চাইলে এই রেফারেন্সটি উল্লেখ করুন।',
      whenLabel: 'কখন',
      untilLabel: 'শেষ',
      partyLabel: 'অতিথি',
      referenceLabel: 'রেফারেন্স',
      closing: 'আপনার অপেক্ষায় রইলাম।',
    },
    pending: {
      subject: 'আপনার বুকিংয়ের অনুরোধ আমরা পেয়েছি',
      heading: 'বুকিংয়ের অনুরোধ পাঠানো হয়েছে',
      intro:
        'আপনার অনুরোধ আমরা জায়গাটির কাছে পৌঁছে দিয়েছি, তারা নিশ্চিত করলেই আবার লিখব। এখনো কিছুই বুক করা হয়নি।',
      whenLabel: 'অনুরোধের সময়',
      untilLabel: 'শেষ',
      partyLabel: 'অতিথি',
      referenceLabel: 'রেফারেন্স',
      closing: 'শিগগিরই যোগাযোগ করব।',
    },
  },
  ur: {
    confirmed: {
      subject: 'آپ کی بکنگ کنفرم ہو گئی ہے',
      heading: 'بکنگ کنفرم',
      intro: 'آپ کی میز بک ہو گئی ہے۔ کچھ بھی تبدیل کرنا ہو تو یہ ریفرنس بتائیں۔',
      whenLabel: 'کب',
      untilLabel: 'اختتام',
      partyLabel: 'افراد',
      referenceLabel: 'ریفرنس',
      closing: 'ہم آپ کے منتظر ہیں۔',
    },
    pending: {
      subject: 'ہمیں آپ کی بکنگ کی درخواست مل گئی ہے',
      heading: 'بکنگ کی درخواست بھیج دی گئی',
      intro:
        'ہم نے آپ کی درخواست مقام تک پہنچا دی ہے اور ان کی تصدیق ہوتے ہی دوبارہ لکھیں گے۔ ابھی کچھ بھی بک نہیں ہوا۔',
      whenLabel: 'درخواست کردہ وقت',
      untilLabel: 'اختتام',
      partyLabel: 'افراد',
      referenceLabel: 'ریفرنس',
      closing: 'ہم جلد رابطہ کریں گے۔',
    },
  },
}

/**
 * A stay confirmed straight away (14 December 2026, revised email wording,
 * email 13): it said "Your table is booked", the restaurant sentence.
 */
const STAY_CONFIRMED_INTRO: Record<Locale, string> = {
  en: 'Your stay is confirmed. Please quote this reference if you need to change anything.',
  ar: 'تم تأكيد إقامتك. يرجى ذكر هذا الرقم عند الحاجة إلى أي تعديل.',
  fr: 'Votre séjour est confirmé. Indiquez cette référence si vous devez modifier quelque chose.',
  es: 'Tu estancia está confirmada. Indica esta referencia si necesitas cambiar algo.',
  pt: 'A sua estadia está confirmada. Informe esta referência se precisar mudar alguma coisa.',
  ru: 'Ваше проживание подтверждено. Если нужно что-то изменить, укажите этот номер.',
  zh: '您的住宿已确认。如需更改，请提供此预订编号。',
  hi: 'आपका ठहराव पक्का हो गया है। कुछ भी बदलना हो तो यह रेफ़रेंस नंबर बताएँ।',
  bn: 'আপনার থাকা নিশ্চিত হয়েছে। কিছু পরিবর্তন করতে চাইলে এই রেফারেন্সটি উল্লেখ করুন।',
  ur: 'آپ کا قیام کنفرم ہو گیا ہے۔ کچھ بھی تبدیل کرنا ہو تو یہ ریفرنس بتائیں۔',
}

/** Anything that is not a live booking is not something we write about. */
const copyFor = (status: BookingStatus, locale: Locale): Copy | null => {
  if (status === 'confirmed') return COPY[locale].confirmed
  if (status === 'pending') return COPY[locale].pending
  return null
}

/**
 * Who is speaking, when a reason is included.
 *
 * The sentence after this comes from the restaurant, not from us, and the reader
 * has to be able to tell. Without the attribution a blunt "we are fully booked"
 * reads as Vardenia's verdict on their evening, and a rude one would read as
 * ours. Kept beside the copy rather than in the messages file because this is
 * email, which has no `next-intl` around it.
 */
const REASON_LABEL: Record<Locale, string> = {
  en: 'The business said:',
  ar: 'قال المكان:',
  fr: "L'établissement a précisé :",
  es: 'El local dijo:',
  pt: 'O estabelecimento disse:',
  ru: 'Заведение сообщило:',
  zh: '商户留言：',
  hi: 'उस जगह ने कहा:',
  bn: 'জায়গাটি জানিয়েছে:',
  ur: 'مقام نے کہا:',
}

/** The same line naming the place (10 December 2026). */
const REASON_LABEL_NAMED: Record<Locale, string> = {
  en: '{business} said:',
  ar: 'قال {business}:',
  fr: '{business} a précisé :',
  es: '{business} dijo:',
  pt: '{business} disse:',
  ru: '{business} сообщает:',
  zh: '{business} 留言：',
  hi: '{business} ने कहा:',
  bn: '{business} জানিয়েছে:',
  ur: '{business} نے کہا:',
}

/**
 * "What the restaurant can offer today: {text}", printed under the reason on a
 * restaurant's decline (Task 5, 4 December 2026). The text is the restaurant's
 * own, so the label says whose it is, as REASON_LABEL does.
 */
const AVAILABILITY_LABEL: Record<Locale, string> = {
  en: 'What the restaurant can offer today:',
  ar: 'ما يمكن للمطعم تقديمه اليوم:',
  fr: "Ce que le restaurant peut proposer aujourd'hui :",
  es: 'Lo que el restaurante puede ofrecer hoy:',
  pt: 'O que o restaurante pode oferecer hoje:',
  ru: 'Что ресторан может предложить сегодня:',
  zh: '餐厅今天可以提供：',
  hi: 'रेस्तरां आज क्या दे सकता है:',
  bn: 'রেস্তোরাঁ আজ যা দিতে পারে:',
  ur: 'ریستوراں آج کیا پیش کر سکتا ہے:',
}

export interface BookingEmailContent {
  subject: string
  html: string
  text: string
}

/**
 * Built as a pure function so the wording can be tested without sending
 * anything, and so a change to the copy is visible in a diff rather than
 * discovered in somebody's inbox.
 */
export function bookingConfirmationContent({
  name,
  reference,
  status,
  start,
  end,
  partySize,
  locale,
  roomType,
  total,
  cancelUntil,
  cancelWording,
  heldFor,
  answerWithinHours,
  businessName,
  now,
}: Omit<BookingConfirmationArgs, 'payload' | 'to'>): BookingEmailContent | null {
  const base = copyFor(status, locale)
  if (!base) return null
  const place = businessName?.trim()
  // A request names the place it went to (10 December 2026), not "the business".
  const copy =
    status === 'pending' && place
      ? { ...base, intro: PENDING_INTRO_NAMED[locale].replaceAll('{business}', () => place) }
      : status === 'confirmed' && stayNightsOf(start, end) !== null
        ? { ...base, intro: STAY_CONFIRMED_INTRO[locale] }
        : base

  return renderBookingEmail({
    copy,
    ...(place ? { placeName: place } : {}),
    name,
    reference,
    start,
    end,
    partySize,
    locale,
    roomType,
    total,
    // The notice binds an accepted booking; a request hears it on acceptance.
    cancelUntil: status === 'confirmed' ? cancelUntil : undefined,
    cancelWording,
    heldFor: status === 'confirmed' ? heldFor : undefined,
    answerWithinHours: status === 'pending' ? answerWithinHours : undefined,
    now,
  })
}

/**
 * One layout, several messages.
 *
 * Extracted when the status emails arrived, because the alternative was a second
 * copy of the same table markup - and two copies of an email template diverge
 * the first time somebody adjusts a padding value in one of them. Everything
 * that differs between messages is in `copy`.
 */
function renderBookingEmail({
  copy,
  name,
  reference,
  start,
  end,
  partySize,
  locale,
  reason,
  availability,
  roomType,
  total,
  cancelUntil,
  cancelWording,
  heldFor,
  answerWithinHours,
  placeName,
  now = new Date(),
}: {
  copy: Copy
  /** The listing's name, the first row (10 December 2026). */
  placeName?: string
  name: string
  reference: string
  start: Date
  end: Date
  partySize: number
  locale: Locale
  /** What the venue said, when they said anything. See `REASON_LABEL`. */
  reason?: string
  /** What a restaurant can offer today, under the reason. See `AVAILABILITY_LABEL`. */
  availability?: string
  roomType?: string
  total?: number
  /** The free-cancellation cut-off, stated before the closing. See `CANCEL_UNTIL`. */
  cancelUntil?: Date
  /** 'stay' words it for a hotel room or guest house (`CANCEL_UNTIL_STAY`). */
  cancelWording?: CancelNoticeWording
  /** A restaurant table's duration tag. See `HELD_FOR`. */
  heldFor?: DurationMode
  /** A guest house request (10 December 2026): hours the owner has to answer. */
  answerWithinHours?: number
  /** Compared with the cut-off: a passed one is worded as closed (`CANCEL_CLOSED`). */
  now?: Date
}): BookingEmailContent {
  const when = formatWhen(start, locale)
  const wording = cancelWording ?? 'restaurant'
  const untilTable = {
    restaurant: CANCEL_UNTIL,
    venue: CANCEL_UNTIL_VENUE,
    stay: CANCEL_UNTIL_STAY,
  }[wording]
  const closedTable = {
    restaurant: CANCEL_CLOSED,
    venue: CANCEL_CLOSED_VENUE,
    stay: CANCEL_CLOSED_STAY,
  }[wording]
  const notice =
    cancelUntil && Number.isFinite(cancelUntil.getTime())
      ? cancelUntil.getTime() <= now.getTime()
        ? (closedTable[locale] ?? closedTable.en)
        : (untilTable[locale] ?? untilTable.en).replace('{time}', () =>
            formatWhen(cancelUntil, locale),
          )
      : null
  const held = !heldFor
    ? null
    : heldFor === '2h' && end.getTime() - start.getTime() < TWO_HOURS_MS
      ? (HELD_UNTIL[locale] ?? HELD_UNTIL.en).replace(
          '{time}',
          `\u2066${formatTime(end, locale)}\u2069`,
        )
      : heldFor === 'open' && wording === 'venue'
        ? (HELD_OPEN_VENUE[locale] ?? HELD_OPEN_VENUE.en)
        : (HELD_FOR[heldFor]?.[locale] ?? HELD_FOR[heldFor]?.en ?? null)
  const answer = answerWithinHours
    ? (ANSWER_WITHIN[locale] ?? ANSWER_WITHIN.en).replace('{hours}', String(answerWithinHours))
    : null
  const after = [answer, held, notice].filter((line): line is string => Boolean(line))
  const until = formatTime(end, locale)
  const said = (reason ?? '').trim()
  const offer = (availability ?? '').trim()
  const venueLines = [
    ...(said
      ? [
          `${
            placeName
              ? REASON_LABEL_NAMED[locale].replaceAll('{business}', () => placeName)
              : REASON_LABEL[locale]
          } ${said}`,
        ]
      : []),
    ...(offer ? [`${AVAILABILITY_LABEL[locale]} ${offer}`] : []),
  ]

  const labels = STAY_LABELS[locale] ?? STAY_LABELS.en
  const times = STAY_TIMES[locale] ?? STAY_TIMES.en
  const nights = stayNightsOf(start, end)
  // A stay reads as check-in and check-out days with their times (10 December
  // 2026); a table keeps "When" and "Until".
  const timeRows: [string, string][] =
    nights !== null
      ? [
          [
            labels.checkIn,
            `${formatDay(start, locale)}, ${times.from.replace('{time}', () => formatTime(start, locale))}`,
          ],
          [
            labels.checkOut,
            `${formatDay(end, locale)}, ${times.by.replace('{time}', () => until)}`,
          ],
          [labels.nights, String(nights)],
        ]
      : [
          [copy.whenLabel, when],
          [copy.untilLabel, until],
        ]
  const rows: [string, string][] = [
    ...(placeName ? ([[labels.place, placeName]] as [string, string][]) : []),
    ...timeRows,
    [copy.partyLabel, String(partySize)],
    ...(roomType
      ? ([[ROOMS_LABEL[locale] ?? ROOMS_LABEL.en, roomType]] as [string, string][])
      : []),
    ...(hasTotal(total)
      ? ([[TOTAL_LABEL[locale] ?? TOTAL_LABEL.en, formatUsd(total)]] as [string, string][])
      : []),
    [copy.referenceLabel, reference],
  ]

  const text = [
    `${copy.heading}`,
    '',
    `${name},`,
    '',
    copy.intro,
    ...(venueLines.length > 0 ? ['', ...venueLines] : []),
    '',
    ...rows.map(([label, value]) => `${label}: ${value}`),
    '',
    ...after.flatMap((line) => [line, '']),
    copy.closing,
    'Vardenia',
  ].join('\n')

  // The Tourism Magazine design, like every other email (2 December 2026).
  const { html } = renderSimpleEmail({
    locale,
    heading: copy.heading,
    paragraphs: [`${name},`, copy.intro, ...venueLines],
    rows,
    after: [...after, copy.closing],
  })

  return { subject: copy.subject, html, text }
}

/**
 * Sends, or explains why it did not.
 *
 * Never throws at the caller. A booking that exists without a confirmation is a
 * problem for support; a booking that failed because an email provider had a bad
 * minute is a problem for the customer standing outside a restaurant.
 */
export async function sendBookingConfirmation({
  payload,
  to,
  ...rest
}: BookingConfirmationArgs): Promise<boolean> {
  const content = bookingConfirmationContent(rest)
  if (!content) return false

  try {
    await payload.sendEmail({
      to,
      subject: content.subject,
      html: content.html,
      text: content.text,
    })
    return true
  } catch (error) {
    /**
     * Reported here rather than at the call site, because this function returns
     * `false` instead of rethrowing - so the caller's `.catch` never sees a send
     * failure and would have reported nothing at all.
     *
     * The reference is attached deliberately. It is what makes this recoverable:
     * somebody can look up the booking and write to the customer by hand.
     */
    await reportError(error, {
      source: 'booking.confirmation-email',
      extra: { reference: rest.reference },
    })
    return false
  }
}

// ---------------------------------------------------------------------------
// What we write when the business answers
// ---------------------------------------------------------------------------

/**
 * The outcomes worth an email, which is not the same as the statuses that exist.
 *
 *  - `confirmed`  the business accepted. The message the customer is waiting for.
 *  - `declined`   the business could not take the request. Never confirmed, so
 *                 nothing was ever reserved and the wording must not imply it was.
 *  - `cancelled`  a booking that *was* confirmed has been called off. Different
 *                 news, and worse, because they had planned around it.
 *  - `completed`  the business marked the visit done: an invitation to review.
 *
 * `no-show` is deliberately absent: "you did not turn up" would be an accusation
 * made from a button a busy person pressed at the end of a shift.
 */
/**
 * `expired` is a request the venue never answered, declined automatically when
 * its time arrived (lib/booking-expiry). Never produced by `outcomeFor`, which
 * reads statuses alone and cannot tell silence from a refusal.
 */
export type BookingOutcomeKind = 'confirmed' | 'declined' | 'cancelled' | 'expired' | 'completed'

/**
 * `completed` is the one visit-over message, and it is an invitation rather than
 * a record: the business has marked the visit done, so the guest can now review
 * it on the listing page (lib/review-service refuses a review before that).
 * Never sent for a no-show.
 */

type CopiedKind = Exclude<BookingOutcomeKind, 'expired' | 'completed'>
/**
 * The answer's first sentence naming the place (10 December 2026), in place
 * of "the business". Used when the listing's name could be read.
 */
const OUTCOME_INTRO_NAMED: Record<Locale, { confirmed: string; declined: string }> = {
  en: {
    confirmed:
      'Good news - {business} has confirmed your booking. Please quote this reference if you need to change anything.',
    declined:
      '{business} was not able to take this booking, so nothing has been reserved. Another time may well be free, and other places nearby are on Vardenia.',
  },
  ar: {
    confirmed: 'خبر سار - أكّد {business} حجزك. يرجى ذكر هذا الرقم عند الحاجة إلى أي تعديل.',
    declined:
      'لم يتمكّن {business} من قبول هذا الحجز، لذا لم يتم حجز أي شيء. قد يكون موعد آخر متاحًا، وهناك أماكن أخرى قريبة على فاردينيا.',
  },
  fr: {
    confirmed:
      'Bonne nouvelle : {business} a confirmé votre réservation. Indiquez cette référence si vous devez modifier quoi que ce soit.',
    declined:
      "{business} n'a pas pu accepter cette réservation, rien n'a donc été réservé. Une autre date est peut-être libre, et d'autres adresses proches sont sur Vardenia.",
  },
  es: {
    confirmed:
      'Buenas noticias: {business} ha confirmado tu reserva. Indica esta referencia si necesitas cambiar algo.',
    declined:
      '{business} no ha podido aceptar esta reserva, así que no se ha reservado nada. Puede que otra fecha esté libre, y hay otros lugares cercanos en Vardenia.',
  },
  pt: {
    confirmed:
      'Boas notícias: {business} confirmou a sua reserva. Indique esta referência se precisar de mudar alguma coisa.',
    declined:
      '{business} não conseguiu aceitar esta reserva, por isso nada foi reservado. Outra data pode estar livre, e há outros locais próximos na Vardenia.',
  },
  ru: {
    confirmed:
      'Хорошие новости: {business} подтвердил ваше бронирование. Если нужно что-то изменить, укажите этот номер.',
    declined:
      '{business} не смог принять это бронирование, поэтому ничего не забронировано. Возможно, свободна другая дата, а на Vardenia есть и другие места поблизости.',
  },
  zh: {
    confirmed: '好消息：{business} 已确认您的预订。如需更改，请提供此预订编号。',
    declined:
      '{business} 无法接受此预订，因此未为您预留任何内容。其他时间可能有空位，Vardenia 上也有附近的其他地点。',
  },
  hi: {
    confirmed:
      'अच्छी ख़बर - {business} ने आपकी बुकिंग की पुष्टि कर दी है। कुछ भी बदलना हो तो यह रेफ़रेंस नंबर बताएँ।',
    declined:
      '{business} यह बुकिंग स्वीकार नहीं कर सका, इसलिए कुछ भी आरक्षित नहीं हुआ। कोई और समय खाली हो सकता है, और आसपास की दूसरी जगहें Vardenia पर हैं।',
  },
  bn: {
    confirmed:
      'সুখবর - {business} আপনার বুকিং নিশ্চিত করেছে। কিছু পরিবর্তন করতে চাইলে এই রেফারেন্সটি উল্লেখ করুন।',
    declined:
      '{business} এই বুকিং নিতে পারেনি, তাই কিছুই সংরক্ষিত হয়নি। অন্য সময় খালি থাকতে পারে, এবং কাছাকাছি অন্যান্য জায়গা Vardenia-তে আছে।',
  },
  ur: {
    confirmed:
      'خوشخبری - {business} نے آپ کی بکنگ کی تصدیق کر دی ہے۔ کچھ بھی تبدیل کرنا ہو تو یہ ریفرنس بتائیں۔',
    declined:
      '{business} یہ بکنگ قبول نہیں کر سکا، اس لیے کچھ بھی محفوظ نہیں ہوا۔ کوئی اور وقت خالی ہو سکتا ہے، اور قریب کی دوسری جگہیں Vardenia پر ہیں۔',
  },
}

const OUTCOME_COPY: Record<Locale, Record<CopiedKind, Copy>> = {
  en: {
    confirmed: {
      subject: 'Your booking is confirmed',
      heading: 'Booking confirmed',
      intro:
        'Good news - the business has confirmed your booking. Please quote this reference if you need to change anything.',
      whenLabel: 'When',
      untilLabel: 'Until',
      partyLabel: 'People',
      referenceLabel: 'Reference',
      closing: 'We look forward to seeing you.',
    },
    declined: {
      subject: 'Your booking request could not be taken',
      heading: 'Booking not available',
      intro:
        'The business was not able to take this booking, so nothing has been reserved. Another time may well be free, and other places nearby are on Vardenia.',
      whenLabel: 'You asked for',
      untilLabel: 'Until',
      partyLabel: 'People',
      referenceLabel: 'Reference',
      closing: 'We apologize for the inconvenience.',
    },
    cancelled: {
      subject: 'Your booking has been cancelled',
      heading: 'Booking cancelled',
      intro:
        'This booking has been cancelled and is no longer held. If that is unexpected, quote the reference below and we will look into it.',
      whenLabel: 'Was booked for',
      untilLabel: 'Until',
      partyLabel: 'People',
      referenceLabel: 'Reference',
      closing: 'Sorry for the change.',
    },
  },
  ar: {
    confirmed: {
      subject: 'تم تأكيد حجزك',
      heading: 'تم تأكيد الحجز',
      intro: 'خبر سار - أكّد المكان حجزك. يرجى ذكر هذا الرقم عند الحاجة إلى أي تعديل.',
      whenLabel: 'الموعد',
      untilLabel: 'حتى',
      partyLabel: 'عدد الأشخاص',
      referenceLabel: 'رقم الحجز',
      closing: 'نتطلع إلى استقبالك.',
    },
    declined: {
      subject: 'تعذّر قبول طلب حجزك',
      heading: 'الحجز غير متاح',
      intro:
        'لم يتمكن المكان من قبول هذا الحجز، ولم يتم حجز أي شيء. قد يكون موعد آخر متاحًا، وهناك أماكن أخرى قريبة على فاردينيا.',
      whenLabel: 'الموعد المطلوب',
      untilLabel: 'حتى',
      partyLabel: 'عدد الأشخاص',
      referenceLabel: 'رقم الحجز',
      closing: 'نأسف لهذا الخبر.',
    },
    cancelled: {
      subject: 'تم إلغاء حجزك',
      heading: 'تم إلغاء الحجز',
      intro:
        'تم إلغاء هذا الحجز ولم يعد محجوزًا. إذا كان ذلك غير متوقع، اذكر رقم الحجز أدناه وسنتحقق من الأمر.',
      whenLabel: 'كان محجوزًا في',
      untilLabel: 'حتى',
      partyLabel: 'عدد الأشخاص',
      referenceLabel: 'رقم الحجز',
      closing: 'نأسف لهذا التغيير.',
    },
  },
  fr: {
    confirmed: {
      subject: 'Votre réservation est confirmée',
      heading: 'Réservation confirmée',
      intro:
        "Bonne nouvelle : l'établissement a confirmé votre réservation. Indiquez cette référence si vous devez modifier quoi que ce soit.",
      whenLabel: 'Quand',
      untilLabel: "Jusqu'à",
      partyLabel: 'Personnes',
      referenceLabel: 'Référence',
      closing: 'Nous avons hâte de vous accueillir.',
    },
    declined: {
      subject: "Votre demande de réservation n'a pas pu être acceptée",
      heading: 'Réservation indisponible',
      intro:
        "L'établissement n'a pas pu accepter cette réservation, donc rien n'a été réservé. Un autre créneau est peut-être libre, et d'autres lieux à proximité sont sur Vardenia.",
      whenLabel: 'Vous aviez demandé',
      untilLabel: "Jusqu'à",
      partyLabel: 'Personnes',
      referenceLabel: 'Référence',
      closing: 'Désolés pour cette mauvaise nouvelle.',
    },
    cancelled: {
      subject: 'Votre réservation a été annulée',
      heading: 'Réservation annulée',
      intro:
        "Cette réservation a été annulée et n'est plus tenue. Si c'est inattendu, indiquez la référence ci-dessous et nous regarderons.",
      whenLabel: 'Était réservée pour',
      untilLabel: "Jusqu'à",
      partyLabel: 'Personnes',
      referenceLabel: 'Référence',
      closing: 'Désolés pour ce changement.',
    },
  },
  es: {
    confirmed: {
      subject: 'Tu reserva está confirmada',
      heading: 'Reserva confirmada',
      intro:
        '¡Buenas noticias! El local ha confirmado tu reserva. Indica esta referencia si necesitas cambiar algo.',
      whenLabel: 'Cuándo',
      untilLabel: 'Hasta',
      partyLabel: 'Personas',
      referenceLabel: 'Referencia',
      closing: 'Te esperamos con ganas.',
    },
    declined: {
      subject: 'No se pudo aceptar tu solicitud de reserva',
      heading: 'Reserva no disponible',
      intro:
        'El local no ha podido aceptar esta reserva, así que no se ha reservado nada. Puede que otro horario esté libre, y hay otros lugares cerca en Vardenia.',
      whenLabel: 'Habías pedido',
      untilLabel: 'Hasta',
      partyLabel: 'Personas',
      referenceLabel: 'Referencia',
      closing: 'Lamentamos darte una mala noticia.',
    },
    cancelled: {
      subject: 'Tu reserva ha sido cancelada',
      heading: 'Reserva cancelada',
      intro:
        'Esta reserva se ha cancelado y ya no está guardada. Si no te lo esperabas, indica la referencia de abajo y lo revisaremos.',
      whenLabel: 'Estaba reservada para',
      untilLabel: 'Hasta',
      partyLabel: 'Personas',
      referenceLabel: 'Referencia',
      closing: 'Lamentamos el cambio.',
    },
  },
  pt: {
    confirmed: {
      subject: 'Sua reserva está confirmada',
      heading: 'Reserva confirmada',
      intro:
        'Boa notícia: o estabelecimento confirmou sua reserva. Informe esta referência se precisar mudar alguma coisa.',
      whenLabel: 'Quando',
      untilLabel: 'Até',
      partyLabel: 'Pessoas',
      referenceLabel: 'Referência',
      closing: 'Esperamos por você.',
    },
    declined: {
      subject: 'Não foi possível aceitar seu pedido de reserva',
      heading: 'Reserva indisponível',
      intro:
        'O estabelecimento não pôde aceitar esta reserva, então nada foi reservado. Outro horário pode estar livre, e há outros lugares por perto na Vardenia.',
      whenLabel: 'Você pediu',
      untilLabel: 'Até',
      partyLabel: 'Pessoas',
      referenceLabel: 'Referência',
      closing: 'Sentimos pela má notícia.',
    },
    cancelled: {
      subject: 'Sua reserva foi cancelada',
      heading: 'Reserva cancelada',
      intro:
        'Esta reserva foi cancelada e não está mais garantida. Se isso foi inesperado, informe a referência abaixo e vamos verificar.',
      whenLabel: 'Estava reservada para',
      untilLabel: 'Até',
      partyLabel: 'Pessoas',
      referenceLabel: 'Referência',
      closing: 'Sentimos pela mudança.',
    },
  },
  ru: {
    confirmed: {
      subject: 'Ваше бронирование подтверждено',
      heading: 'Бронирование подтверждено',
      intro:
        'Хорошие новости: заведение подтвердило ваше бронирование. Если нужно что-то изменить, укажите этот номер.',
      whenLabel: 'Когда',
      untilLabel: 'До',
      partyLabel: 'Гостей',
      referenceLabel: 'Номер брони',
      closing: 'Будем рады вас видеть.',
    },
    declined: {
      subject: 'Ваш запрос на бронирование не принят',
      heading: 'Бронирование недоступно',
      intro:
        'Заведение не смогло принять это бронирование, поэтому ничего не забронировано. Возможно, свободно другое время, а другие места поблизости есть на Vardenia.',
      whenLabel: 'Вы просили',
      untilLabel: 'До',
      partyLabel: 'Гостей',
      referenceLabel: 'Номер брони',
      closing: 'Жаль, что пишем с плохими новостями.',
    },
    cancelled: {
      subject: 'Ваше бронирование отменено',
      heading: 'Бронирование отменено',
      intro:
        'Это бронирование отменено и больше не действует. Если это неожиданно, укажите номер ниже, и мы разберёмся.',
      whenLabel: 'Было забронировано на',
      untilLabel: 'До',
      partyLabel: 'Гостей',
      referenceLabel: 'Номер брони',
      closing: 'Сожалеем об изменении.',
    },
  },
  zh: {
    confirmed: {
      subject: '您的预订已确认',
      heading: '预订已确认',
      intro: '好消息：商户已确认您的预订。如需更改，请提供此预订编号。',
      whenLabel: '时间',
      untilLabel: '结束',
      partyLabel: '人数',
      referenceLabel: '预订编号',
      closing: '期待您的光临。',
    },
    declined: {
      subject: '您的预订请求未能被接受',
      heading: '无法预订',
      intro:
        '商户未能接受此次预订，因此没有为您预留任何餐位。其他时段可能还有空位，Vardenia 上也有附近的其他地点。',
      whenLabel: '您请求的时间',
      untilLabel: '结束',
      partyLabel: '人数',
      referenceLabel: '预订编号',
      closing: '很抱歉带来这个消息。',
    },
    cancelled: {
      subject: '您的预订已取消',
      heading: '预订已取消',
      intro:
        '此预订已被取消，不再为您保留。如果这出乎您的意料，请提供下方的预订编号，我们会查明情况。',
      whenLabel: '原预订时间',
      untilLabel: '结束',
      partyLabel: '人数',
      referenceLabel: '预订编号',
      closing: '很抱歉有此变动。',
    },
  },
  hi: {
    confirmed: {
      subject: 'आपकी बुकिंग पक्की हो गई है',
      heading: 'बुकिंग पक्की',
      intro:
        'अच्छी ख़बर: उस जगह ने आपकी बुकिंग पक्की कर दी है। कुछ भी बदलना हो तो यह रेफ़रेंस नंबर बताएँ।',
      whenLabel: 'कब',
      untilLabel: 'समाप्ति',
      partyLabel: 'मेहमान',
      referenceLabel: 'रेफ़रेंस',
      closing: 'आपका इंतज़ार रहेगा।',
    },
    declined: {
      subject: 'आपका बुकिंग अनुरोध स्वीकार नहीं हो सका',
      heading: 'बुकिंग उपलब्ध नहीं',
      intro:
        'वह जगह यह बुकिंग नहीं ले सकी, इसलिए कुछ भी बुक नहीं हुआ है। हो सकता है कोई दूसरा समय ख़ाली हो, और आसपास की दूसरी जगहें Vardenia पर हैं।',
      whenLabel: 'आपने माँगा था',
      untilLabel: 'समाप्ति',
      partyLabel: 'मेहमान',
      referenceLabel: 'रेफ़रेंस',
      closing: 'निराशाजनक ख़बर के लिए माफ़ी चाहते हैं।',
    },
    cancelled: {
      subject: 'आपकी बुकिंग रद्द कर दी गई है',
      heading: 'बुकिंग रद्द',
      intro:
        'यह बुकिंग रद्द कर दी गई है और अब आपके लिए रखी नहीं गई है। अगर यह अप्रत्याशित है, तो नीचे दिया रेफ़रेंस बताएँ और हम इसकी जाँच करेंगे।',
      whenLabel: 'बुकिंग का समय था',
      untilLabel: 'समाप्ति',
      partyLabel: 'मेहमान',
      referenceLabel: 'रेफ़रेंस',
      closing: 'इस बदलाव के लिए माफ़ी चाहते हैं।',
    },
  },
  bn: {
    confirmed: {
      subject: 'আপনার বুকিং নিশ্চিত হয়েছে',
      heading: 'বুকিং নিশ্চিত',
      intro:
        'সুখবর: জায়গাটি আপনার বুকিং নিশ্চিত করেছে। কিছু পরিবর্তন করতে চাইলে এই রেফারেন্সটি উল্লেখ করুন।',
      whenLabel: 'কখন',
      untilLabel: 'শেষ',
      partyLabel: 'অতিথি',
      referenceLabel: 'রেফারেন্স',
      closing: 'আপনার অপেক্ষায় রইলাম।',
    },
    declined: {
      subject: 'আপনার বুকিংয়ের অনুরোধ গ্রহণ করা যায়নি',
      heading: 'বুকিং পাওয়া যায়নি',
      intro:
        'জায়গাটি এই বুকিং নিতে পারেনি, তাই কিছুই বুক করা হয়নি। অন্য কোনো সময় হয়তো খালি আছে, আর কাছাকাছি অন্য জায়গাগুলো Vardenia-তে আছে।',
      whenLabel: 'আপনি চেয়েছিলেন',
      untilLabel: 'শেষ',
      partyLabel: 'অতিথি',
      referenceLabel: 'রেফারেন্স',
      closing: 'হতাশাজনক খবরের জন্য দুঃখিত।',
    },
    cancelled: {
      subject: 'আপনার বুকিং বাতিল করা হয়েছে',
      heading: 'বুকিং বাতিল',
      intro:
        'এই বুকিংটি বাতিল করা হয়েছে এবং আর রাখা নেই। এটি অপ্রত্যাশিত হলে নিচের রেফারেন্সটি উল্লেখ করুন, আমরা খতিয়ে দেখব।',
      whenLabel: 'বুক করা ছিল',
      untilLabel: 'শেষ',
      partyLabel: 'অতিথি',
      referenceLabel: 'রেফারেন্স',
      closing: 'এই পরিবর্তনের জন্য দুঃখিত।',
    },
  },
  ur: {
    confirmed: {
      subject: 'آپ کی بکنگ کنفرم ہو گئی ہے',
      heading: 'بکنگ کنفرم',
      intro:
        'خوش خبری: مقام نے آپ کی بکنگ کنفرم کر دی ہے۔ کچھ بھی تبدیل کرنا ہو تو یہ ریفرنس بتائیں۔',
      whenLabel: 'کب',
      untilLabel: 'اختتام',
      partyLabel: 'افراد',
      referenceLabel: 'ریفرنس',
      closing: 'ہم آپ کے منتظر ہیں۔',
    },
    declined: {
      subject: 'آپ کی بکنگ کی درخواست قبول نہیں ہو سکی',
      heading: 'بکنگ دستیاب نہیں',
      intro:
        'مقام یہ بکنگ قبول نہیں کر سکا، اس لیے کچھ بھی بک نہیں ہوا۔ ممکن ہے کوئی اور وقت خالی ہو، اور آس پاس کے دوسرے مقامات Vardenia پر موجود ہیں۔',
      whenLabel: 'آپ نے مانگا تھا',
      untilLabel: 'اختتام',
      partyLabel: 'افراد',
      referenceLabel: 'ریفرنس',
      closing: 'مایوس کن خبر کے لیے معذرت۔',
    },
    cancelled: {
      subject: 'آپ کی بکنگ منسوخ کر دی گئی ہے',
      heading: 'بکنگ منسوخ',
      intro:
        'یہ بکنگ منسوخ کر دی گئی ہے اور اب آپ کے لیے محفوظ نہیں۔ اگر یہ غیر متوقع ہے تو نیچے دیا گیا ریفرنس بتائیں، ہم اس کی جانچ کریں گے۔',
      whenLabel: 'بکنگ کا وقت تھا',
      untilLabel: 'اختتام',
      partyLabel: 'افراد',
      referenceLabel: 'ریفرنس',
      closing: 'اس تبدیلی کے لیے معذرت۔',
    },
  },
}

/**
 * A request nobody answered. Labelled like a decline, but honest about why:
 * the venue did not refuse, it did not reply, and the guest should not read
 * that as a verdict on their evening.
 */
/**
 * A guest house request the owner did not answer in time (10 December 2026):
 * declined after the answer window, like Airbnb and Vrbo, so the dates do not
 * stay held until check-in. Every language but English needs a native review.
 */
const ANSWER_WITHIN: Record<Locale, string> = {
  en: 'The owner has {hours} hours to answer. If they do not, the request is declined automatically and the dates are free again.',
  ar: 'لدى المالك {hours} ساعة للرد. إذا لم يرد، يُرفض الطلب تلقائيًا وتصبح التواريخ متاحة مجددًا.',
  fr: 'Le propriétaire a {hours} heures pour répondre. Sans réponse, la demande est refusée automatiquement et les dates sont de nouveau libres.',
  es: 'El propietario tiene {hours} horas para responder. Si no lo hace, la solicitud se rechaza automáticamente y las fechas quedan libres.',
  pt: 'O proprietário tem {hours} horas para responder. Se não responder, o pedido é recusado automaticamente e as datas ficam livres.',
  ru: 'У владельца есть {hours} часа, чтобы ответить. Если ответа не будет, запрос отклоняется автоматически и даты снова свободны.',
  zh: '房东有 {hours} 小时回复。如未回复，请求将被自动拒绝，日期重新开放。',
  hi: 'मालिक के पास जवाब देने के लिए {hours} घंटे हैं। जवाब न मिलने पर अनुरोध अपने-आप अस्वीकार हो जाएगा और तारीखें फिर से खाली होंगी।',
  bn: 'মালিকের উত্তর দেওয়ার জন্য {hours} ঘণ্টা আছে। উত্তর না দিলে অনুরোধটি স্বয়ংক্রিয়ভাবে বাতিল হবে এবং তারিখগুলো আবার খালি হবে।',
  ur: 'مالک کے پاس جواب دینے کے لیے {hours} گھنٹے ہیں۔ جواب نہ ملنے پر درخواست خود بخود مسترد ہو جائے گی اور تاریخیں دوبارہ خالی ہوں گی۔',
}

const EXPIRED_WINDOW_INTRO: Record<Locale, string> = {
  en: 'The owner did not answer your request within {hours} hours, so it was declined automatically and nothing has been reserved. You can check availability and ask once more or choose another place on Vardenia.',
  ar: 'لم يرد المالك على طلبك خلال {hours} ساعة، لذلك رُفض تلقائيًا ولم يتم حجز أي شيء. يمكنك التحقق من التوفر والطلب مرة أخرى أو اختيار مكان آخر على فاردينيا.',
  fr: "Le propriétaire n'a pas répondu à votre demande dans les {hours} heures, elle a donc été refusée automatiquement et rien n'a été réservé. Les dates sont de nouveau libres ; vous pouvez redemander ou choisir un autre lieu sur Vardenia.",
  es: 'El propietario no respondió a tu solicitud en {hours} horas, así que se rechazó automáticamente y no se ha reservado nada. Las fechas vuelven a estar libres; puedes volver a pedirlo o elegir otro lugar en Vardenia.',
  pt: 'O proprietário não respondeu ao seu pedido em {hours} horas, por isso foi recusado automaticamente e nada foi reservado. As datas estão livres de novo; pode pedir outra vez ou escolher outro lugar na Vardenia.',
  ru: 'Владелец не ответил на ваш запрос в течение {hours} часов, поэтому он отклонён автоматически и ничего не забронировано. Даты снова свободны; можно отправить запрос ещё раз или выбрать другое место на Vardenia.',
  zh: '房东未在 {hours} 小时内回复您的请求，因此已被自动拒绝，未预订任何内容。日期已重新开放；您可以再次申请，或在 Vardenia 上选择其他地方。',
  hi: 'मालिक ने {hours} घंटे में आपके अनुरोध का जवाब नहीं दिया, इसलिए वह अपने-आप अस्वीकार हो गया और कुछ भी बुक नहीं हुआ। तारीखें फिर से खाली हैं; आप दोबारा अनुरोध कर सकते हैं या Vardenia पर कोई और जगह चुन सकते हैं।',
  bn: 'মালিক {hours} ঘণ্টার মধ্যে আপনার অনুরোধের উত্তর দেননি, তাই এটি স্বয়ংক্রিয়ভাবে বাতিল হয়েছে এবং কিছুই বুক হয়নি। তারিখগুলো আবার খালি; আপনি আবার অনুরোধ করতে পারেন বা Vardenia-তে অন্য জায়গা বেছে নিতে পারেন।',
  ur: 'مالک نے {hours} گھنٹوں میں آپ کی درخواست کا جواب نہیں دیا، اس لیے وہ خود بخود مسترد ہو گئی اور کچھ بھی بُک نہیں ہوا۔ تاریخیں دوبارہ خالی ہیں؛ آپ دوبارہ درخواست کر سکتے ہیں یا Vardenia پر کوئی اور جگہ چن سکتے ہیں۔',
}

const EXPIRED_COPY: Record<Locale, Pick<Copy, 'subject' | 'heading' | 'intro'>> = {
  en: {
    subject: 'Your booking request was not answered',
    heading: 'Your booking request has expired',
    intro:
      'The venue did not respond before the response deadline, so nothing has been reserved. Another time may well be free, and other places nearby are on Vardenia.',
  },
  ar: {
    subject: 'لم يتم الرد على طلب حجزك',
    heading: 'انتهت صلاحية طلب حجزك',
    intro:
      'لم يرد المكان قبل انتهاء مهلة الرد، ولم يتم حجز أي شيء. قد يكون موعد آخر متاحًا، وهناك أماكن أخرى قريبة على فاردينيا.',
  },
  fr: {
    subject: 'Votre demande de réservation est restée sans réponse',
    heading: "Pas de réponse de l'établissement",
    intro:
      "L'établissement n'a pas répondu à votre demande avant l'heure choisie, donc rien n'a été réservé. Un autre créneau est peut-être libre, et d'autres lieux à proximité sont sur Vardenia.",
  },
  es: {
    subject: 'Tu solicitud de reserva no ha recibido respuesta',
    heading: 'Sin respuesta del local',
    intro:
      'El local no respondió a tu solicitud antes de la hora elegida, así que no se ha reservado nada. Puede que otro horario esté libre, y hay otros lugares cerca en Vardenia.',
  },
  pt: {
    subject: 'O seu pedido de reserva não teve resposta',
    heading: 'Sem resposta do estabelecimento',
    intro:
      'O estabelecimento não respondeu ao seu pedido antes da hora escolhida, então nada foi reservado. Outro horário pode estar livre, e há outros lugares por perto na Vardenia.',
  },
  ru: {
    subject: 'Ваш запрос на бронирование остался без ответа',
    heading: 'Заведение не ответило',
    intro:
      'Заведение не ответило на ваш запрос до выбранного времени, поэтому ничего не забронировано. Возможно, свободно другое время, а другие места поблизости есть на Vardenia.',
  },
  zh: {
    subject: '您的预订请求未获回复',
    heading: '商户未回复',
    intro:
      '商户在您选择的时间之前没有回复您的请求，因此没有为您预留任何位置。其他时段可能还有空位，Vardenia 上也有附近的其他地点。',
  },
  hi: {
    subject: 'आपके बुकिंग अनुरोध का जवाब नहीं मिला',
    heading: 'उस जगह से कोई जवाब नहीं',
    intro:
      'उस जगह ने आपके चुने हुए समय से पहले आपके अनुरोध का जवाब नहीं दिया, इसलिए कुछ भी बुक नहीं हुआ है। हो सकता है कोई दूसरा समय ख़ाली हो, और आसपास की दूसरी जगहें Vardenia पर हैं।',
  },
  bn: {
    subject: 'আপনার বুকিং অনুরোধের কোনো উত্তর আসেনি',
    heading: 'জায়গাটি থেকে কোনো উত্তর নেই',
    intro:
      'আপনার বেছে নেওয়া সময়ের আগে জায়গাটি আপনার অনুরোধের উত্তর দেয়নি, তাই কিছুই বুক করা হয়নি। অন্য কোনো সময় হয়তো খালি আছে, আর কাছাকাছি অন্য জায়গাগুলো Vardenia-তে আছে।',
  },
  ur: {
    subject: 'آپ کی بکنگ کی درخواست کا جواب نہیں ملا',
    heading: 'مقام کی طرف سے کوئی جواب نہیں',
    intro:
      'مقام نے آپ کے منتخب کردہ وقت سے پہلے آپ کی درخواست کا جواب نہیں دیا، اس لیے کچھ بھی بک نہیں ہوا۔ ممکن ہے کوئی اور وقت خالی ہو، اور آس پاس کے دوسرے مقامات Vardenia پر موجود ہیں۔',
  },
}

/**
 * The review invitation: wording over the confirmed copy's labels, the way
 * EXPIRED_COPY is laid over the declined copy's.
 */
const COMPLETED_COPY: Record<
  Locale,
  Pick<Copy, 'subject' | 'heading' | 'intro' | 'closing'> & {
    /** The intro when the business name could not be read: names nobody. */
    introUnnamed: string
  }
> = {
  en: {
    subject: 'Thank you for your visit - tell others how it was',
    heading: 'You can now write a review',
    intro:
      '{business} has marked your visit as done. You can now write a review of it on its Vardenia page; it helps other travellers choose.',
    introUnnamed:
      "Your visit has been marked as done. You can now write a review on the place's Vardenia page; it helps other travellers choose.",
    closing: 'Thank you for choosing Vardenia.',
  },
  ar: {
    subject: 'شكرًا لزيارتك - شاركنا رأيك',
    heading: 'يمكنك الآن كتابة تقييم',
    intro:
      'سجّل {business} أن زيارتك قد تمت. يمكنك الآن كتابة تقييم له على صفحته في فاردينيا، فهو يساعد المسافرين الآخرين على الاختيار.',
    introUnnamed:
      'تم تسجيل زيارتك على أنها تمت. يمكنك الآن كتابة تقييم للمكان على صفحته في فاردينيا، فهو يساعد المسافرين الآخرين على الاختيار.',
    closing: 'شكرًا لاختيارك فاردينيا.',
  },
  fr: {
    subject: "Merci de votre visite - dites aux autres comment c'était",
    heading: 'Vous pouvez maintenant laisser un avis',
    intro:
      '{business} a marqué votre visite comme effectuée. Vous pouvez maintenant laisser un avis sur sa page Vardenia ; cela aide les autres voyageurs à choisir.',
    introUnnamed:
      "Votre visite a été marquée comme effectuée. Vous pouvez maintenant laisser un avis sur la page Vardenia de l'établissement ; cela aide les autres voyageurs à choisir.",
    closing: "Merci d'avoir choisi Vardenia.",
  },
  es: {
    subject: 'Gracias por tu visita - cuenta a otros cómo fue',
    heading: 'Ya puedes escribir una reseña',
    intro:
      '{business} ha marcado tu visita como realizada. Ya puedes escribir una reseña en su página de Vardenia; ayuda a otros viajeros a elegir.',
    introUnnamed:
      'Tu visita se ha marcado como realizada. Ya puedes escribir una reseña en la página de Vardenia del lugar; ayuda a otros viajeros a elegir.',
    closing: 'Gracias por elegir Vardenia.',
  },
  pt: {
    subject: 'Obrigado pela sua visita - conte aos outros como foi',
    heading: 'Já pode escrever uma avaliação',
    intro:
      '{business} marcou a sua visita como concluída. Já pode escrever uma avaliação na sua página da Vardenia; ajuda outros viajantes a escolher.',
    introUnnamed:
      'A sua visita foi marcada como concluída. Já pode escrever uma avaliação na página da Vardenia do local; ajuda outros viajantes a escolher.',
    closing: 'Obrigado por escolher a Vardenia.',
  },
  ru: {
    subject: 'Спасибо за визит - расскажите другим, как всё прошло',
    heading: 'Теперь вы можете оставить отзыв',
    intro:
      'Заведение «{business}» отметило ваш визит как состоявшийся. Теперь вы можете оставить отзыв об этом месте на его странице Vardenia; это помогает другим путешественникам сделать выбор.',
    introUnnamed:
      'Ваш визит отмечен как состоявшийся. Теперь вы можете оставить отзыв об этом месте на его странице Vardenia; это помогает другим путешественникам сделать выбор.',
    closing: 'Спасибо, что выбрали Vardenia.',
  },
  zh: {
    subject: '感谢您的光临 - 告诉大家体验如何',
    heading: '您现在可以撰写评价了',
    intro:
      '{business} 已将您的这次到访标记为完成。您现在可以在其 Vardenia 页面上撰写评价，这能帮助其他旅行者做出选择。',
    introUnnamed:
      '您的这次到访已被标记为完成。您现在可以在该地点的 Vardenia 页面上撰写评价，这能帮助其他旅行者做出选择。',
    closing: '感谢您选择 Vardenia。',
  },
  hi: {
    subject: 'आपकी यात्रा के लिए धन्यवाद - दूसरों को बताएँ कैसा रहा',
    heading: 'अब आप समीक्षा लिख सकते हैं',
    intro:
      '{business} ने आपकी यात्रा को पूरा हुआ चिह्नित कर दिया है। अब आप उसके Vardenia पेज पर समीक्षा लिख सकते हैं; इससे दूसरे यात्रियों को चुनने में मदद मिलती है।',
    introUnnamed:
      'आपकी यात्रा को पूरा हुआ चिह्नित कर दिया गया है। अब आप उस जगह के Vardenia पेज पर समीक्षा लिख सकते हैं; इससे दूसरे यात्रियों को चुनने में मदद मिलती है।',
    closing: 'Vardenia चुनने के लिए धन्यवाद।',
  },
  bn: {
    subject: 'আপনার আসার জন্য ধন্যবাদ - অন্যদের জানান কেমন ছিল',
    heading: 'এখন আপনি রিভিউ লিখতে পারেন',
    intro:
      '{business} আপনার এই যাওয়াকে সম্পন্ন হিসেবে চিহ্নিত করেছে। এখন আপনি তাদের Vardenia পেজে রিভিউ লিখতে পারেন; এতে অন্য ভ্রমণকারীরা বেছে নিতে সাহায্য পান।',
    introUnnamed:
      'আপনার এই যাওয়াকে সম্পন্ন হিসেবে চিহ্নিত করা হয়েছে। এখন আপনি জায়গাটির Vardenia পেজে রিভিউ লিখতে পারেন; এতে অন্য ভ্রমণকারীরা বেছে নিতে সাহায্য পান।',
    closing: 'Vardenia বেছে নেওয়ার জন্য ধন্যবাদ।',
  },
  ur: {
    subject: 'آپ کے دورے کا شکریہ - دوسروں کو بتائیں کیسا رہا',
    heading: 'اب آپ جائزہ لکھ سکتے ہیں',
    intro:
      '{business} نے آپ کے دورے کو مکمل کے طور پر درج کر دیا ہے۔ اب آپ اس کے Vardenia صفحے پر جائزہ لکھ سکتے ہیں؛ اس سے دوسرے مسافروں کو انتخاب میں مدد ملتی ہے۔',
    introUnnamed:
      'آپ کے دورے کو مکمل کے طور پر درج کر دیا گیا ہے۔ اب آپ اس جگہ کے Vardenia صفحے پر جائزہ لکھ سکتے ہیں؛ اس سے دوسرے مسافروں کو انتخاب میں مدد ملتی ہے۔',
    closing: 'Vardenia کو چننے کا شکریہ۔',
  },
}

/**
 * Which outcome, if any, a status change should be written about.
 *
 * Takes both statuses because `cancelled` means two different things depending
 * on where it came from: from `pending` the business declined a request that was
 * never held, and from `confirmed` it called off something the customer had
 * planned around. Sending the same sentence for both would tell one of them
 * something untrue.
 */
export function outcomeFor(
  from: BookingStatus,
  to: BookingStatus,
): BookingOutcomeKind | 'no-show' | null {
  if (from === to) return null
  // The venue marked the guest absent: the guest is always told (lib/visit-email),
  // with a one-tap "I did come". Not a BookingOutcomeKind: it has its own email.
  if (to === 'no-show') return from === 'confirmed' ? 'no-show' : null
  if (to === 'confirmed') return 'confirmed'
  if (to === 'completed') return from === 'confirmed' ? 'completed' : null
  if (to === 'cancelled') return from === 'pending' ? 'declined' : 'cancelled'
  return null
}

export interface BookingOutcomeArgs {
  payload: Payload
  to: string
  name: string
  reference: string
  outcome: BookingOutcomeKind
  start: Date
  end: Date
  partySize: number
  locale: Locale
  /** The quoted total in USD, shown on an accepted booking (10 December 2026). */
  total?: number
  /**
   * What the venue said, when they wrote anything. Optional and usually absent:
   * a restaurant answering thirty requests at the end of a shift is not going to
   * explain each one, and the message has to read properly without it.
   */
  reason?: string
  /** Restaurants only: what they can offer today. Printed on a decline or call-off. */
  availability?: string
  /** Named in the review invitation (`completed`); text only, no link. */
  businessName?: string
  /** The free-cancellation cut-off; stated on `confirmed` only. */
  cancelUntil?: Date
  /** 'restaurant' (default) or 'stay' (Task 12b). */
  cancelWording?: CancelNoticeWording
  /** A restaurant table's duration tag; stated on `confirmed` only (PRD B3). */
  heldFor?: DurationMode
  /** `expired` because the owner did not answer within the window, not at the start. */
  expiredWindowHours?: number
  /** The clock the cut-off is compared with; now unless a test fixes it. */
  now?: Date
}

/**
 * The review invitation's copy. The intro names the business; when its name
 * could not be read, a neutral sentence that names nobody (not "Vardenia has
 * marked your visit", which is not true: the business marked it).
 */
function completedCopy(locale: Locale, businessName: string | undefined): Copy {
  const { introUnnamed, ...completed } = COMPLETED_COPY[locale]
  const name = businessName?.trim()
  return {
    ...OUTCOME_COPY[locale].confirmed,
    ...completed,
    // Raw here: renderBookingEmail escapes the intro for html.
    intro: name ? completed.intro.replaceAll('{business}', () => name) : introUnnamed,
  }
}

/** Pure, like the confirmation content, so the wording is testable. */
export function bookingOutcomeContent({
  name,
  reference,
  outcome,
  start,
  end,
  partySize,
  locale,
  reason,
  availability,
  businessName,
  total,
  cancelUntil,
  cancelWording,
  heldFor,
  expiredWindowHours,
  now,
}: Omit<BookingOutcomeArgs, 'payload' | 'to'>): BookingEmailContent {
  const place = businessName?.trim()
  const chosen =
    outcome === 'expired' && expiredWindowHours
      ? {
          ...OUTCOME_COPY[locale].declined,
          ...EXPIRED_COPY[locale],
          intro: (EXPIRED_WINDOW_INTRO[locale] ?? EXPIRED_WINDOW_INTRO.en).replace(
            '{hours}',
            String(expiredWindowHours),
          ),
        }
      : outcome === 'expired'
        ? { ...OUTCOME_COPY[locale].declined, ...EXPIRED_COPY[locale] }
        : outcome === 'completed'
          ? completedCopy(locale, businessName)
          : OUTCOME_COPY[locale][outcome]
  // The answer names the place (10 December 2026), not "the business".
  const named =
    place && (outcome === 'confirmed' || outcome === 'declined')
      ? OUTCOME_INTRO_NAMED[locale][outcome].replaceAll('{business}', () => place)
      : null
  const copy = named ? { ...chosen, intro: named } : chosen
  return renderBookingEmail({
    copy,
    name,
    reference,
    start,
    end,
    partySize,
    locale,
    ...(place ? { placeName: place } : {}),
    ...(outcome === 'confirmed' && hasTotal(total) ? { total } : {}),
    /**
     * Only on the bad news. `confirmed` carries no reason today, and if a venue
     * ever leaves one on a booking they then accept, "the business said: we are
     * fully booked" underneath "Booking confirmed" would be a contradiction we
     * printed ourselves. Nor on an expired request: the reason is printed as
     * the venue's words, and nobody at the venue said anything.
     */
    reason: outcome === 'declined' || outcome === 'cancelled' ? reason : undefined,
    availability: outcome === 'declined' || outcome === 'cancelled' ? availability : undefined,
    cancelUntil: outcome === 'confirmed' ? cancelUntil : undefined,
    cancelWording,
    heldFor: outcome === 'confirmed' ? heldFor : undefined,
    now,
  })
}

/**
 * Sends, and never throws at the caller.
 *
 * Called from an `afterChange` hook, so the booking has already been written by
 * the time this runs. Letting a mail failure escape would turn a successful
 * confirmation into a 500 for the owner who pressed Accept, and leave them
 * pressing it again against a booking that is already confirmed.
 */
export async function sendBookingOutcome({
  payload,
  to,
  ...rest
}: BookingOutcomeArgs): Promise<boolean> {
  const content = bookingOutcomeContent(rest)

  try {
    await payload.sendEmail({
      to,
      subject: content.subject,
      html: content.html,
      text: content.text,
    })
    return true
  } catch (error) {
    await reportError(error, {
      source: 'booking.outcome-email',
      extra: { reference: rest.reference, outcome: rest.outcome },
    })
    return false
  }
}

// ---------------------------------------------------------------------------
// What we write to the venue
// ---------------------------------------------------------------------------

/**
 * Tells a business that a booking it was holding has been called off.
 *
 * The first message this product ever sends a partner, and it exists because the
 * dashboard alone does not solve the problem. A venue does not sit refreshing a
 * page; without this a table stays held for somebody who decided last week not
 * to come, and the venue finds out when the evening is over. That is the part of
 * a cancellation that actually costs money.
 *
 * # Both languages, like the partner password email
 *
 * The booking carries the *customer's* language, which says nothing about the
 * person who runs the restaurant. We have never asked a partner what they read,
 * so both go in one message rather than one being guessed.
 */
/**
 * A stay's facts for the owner's emails (10 December 2026): check-in and
 * check-out days with their times and the nights, in English rows and labelled
 * Arabic lines. Null when the booking is not a stay (see stayNightsOf).
 */
function venueStayFacts(
  start: Date,
  end: Date | undefined,
): { rows: [string, string][]; ar: string[] } | null {
  if (!end) return null
  const nights = stayNightsOf(start, end)
  if (nights === null) return null
  const en = STAY_TIMES.en
  const ar = STAY_TIMES.ar
  const labelsAr = STAY_LABELS.ar
  return {
    rows: [
      [
        'Check-in',
        `${formatDay(start, 'en')}, ${en.from.replace('{time}', () => formatTime(start, 'en'))}`,
      ],
      [
        'Check-out',
        `${formatDay(end, 'en')}, ${en.by.replace('{time}', () => formatTime(end, 'en'))}`,
      ],
      ['Nights', String(nights)],
    ],
    ar: [
      `${labelsAr.checkIn}: ${formatDay(start, 'ar')}، ${ar.from.replace('{time}', () => formatTime(start, 'ar'))}`,
      `${labelsAr.checkOut}: ${formatDay(end, 'ar')}، ${ar.by.replace('{time}', () => formatTime(end, 'ar'))}`,
      `${labelsAr.nights}: ${nights}`,
    ],
  }
}

export interface VenueCancellationArgs {
  payload: Payload
  to: string
  businessName: string
  guestName: string
  reference: string
  start: Date
  /** The booking's end: a stay shows check-in, check-out and nights (10 December 2026). */
  end?: Date
  partySize: number
  /** True when the booking had been confirmed, so the table was genuinely held. */
  wasConfirmed: boolean
}

export function venueCancellationContent({
  businessName,
  guestName,
  reference,
  start,
  end,
  partySize,
  wasConfirmed,
}: Omit<VenueCancellationArgs, 'payload' | 'to'>): BookingEmailContent {
  const whenEn = formatWhen(start, 'en')
  const whenAr = formatWhen(start, 'ar')
  const stay = venueStayFacts(start, end)

  /**
   * A confirmed booking freed a table; a pending one was only ever a request.
   * Saying "a table is now free" about something the venue never accepted would
   * be telling them about a table they did not know they had lost.
   */
  // A stay frees its dates, a restaurant its table (10 December 2026).
  const leadEn = wasConfirmed
    ? stay
      ? `A confirmed booking at ${businessName} has been cancelled, so those dates are free again.`
      : `A confirmed booking at ${businessName} has been cancelled, so that table is free again.`
    : stay
      ? `A booking request at ${businessName} has been withdrawn. There is nothing to answer, and the dates are free again.`
      : `A booking request at ${businessName} has been withdrawn. There is nothing to answer.`

  const leadAr = wasConfirmed
    ? stay
      ? `تم إلغاء حجز مؤكّد في ${businessName}، وأصبحت هذه التواريخ متاحة مجددًا.`
      : `تم إلغاء حجز مؤكّد في ${businessName}، والطاولة متاحة الآن.`
    : stay
      ? `تم سحب طلب حجز في ${businessName}. لا حاجة للرد عليه، وأصبحت التواريخ متاحة مجددًا.`
      : `تم سحب طلب حجز في ${businessName}. لا حاجة للرد عليه.`

  const subject = wasConfirmed
    ? `Booking cancelled - ${reference}`
    : `Booking request withdrawn - ${reference}`

  return venueEmail({
    subject,
    heading: wasConfirmed ? 'Booking cancelled' : 'Request withdrawn',
    leadEn,
    leadAr,
    rows: [
      ['Guest', guestName || 'Guest'],
      ...(stay ? stay.rows : ([['When', whenEn]] as [string, string][])),
      ['People', String(partySize)],
      ['Reference', reference],
    ],
    detailAr: stay
      ? [...stay.ar, `عدد الأشخاص: ${partySize}`, `رقم الحجز: ${reference}`]
      : [`${whenAr} - ${partySize}`, reference],
    link: `${siteOrigin()}/partner`,
  })
}

/**
 * The one layout every message to a venue uses: English, then Arabic, then a
 * link to the dashboard. Shared so the request and cancellation emails cannot
 * drift apart in look or in what they promise.
 */
interface VenueEmailParts {
  subject: string
  heading: string
  leadEn: string
  leadAr: string
  rows: [string, string][]
  /** The short facts repeated under the Arabic lead, one per line. */
  detailAr: string[]
  /** Where "Your bookings" points. */
  link: string
}

function venueEmail({
  subject,
  heading,
  leadEn,
  leadAr,
  rows,
  detailAr,
  link,
}: VenueEmailParts): BookingEmailContent {
  const text = [
    leadEn,
    '',
    ...rows.map(([label, value]) => `${label}: ${value}`),
    '',
    `Your bookings: ${link}`,
    '',
    '---',
    '',
    leadAr,
    '',
    ...detailAr,
    '',
    `حجوزاتك: ${link}`,
    '',
    'Vardenia',
  ].join('\n')

  // The Tourism Magazine design, English then Arabic (2 December 2026).
  const { html } = renderSimpleEmail({
    locale: 'en',
    heading,
    paragraphs: [leadEn],
    rows,
    link: { href: link, label: 'Your bookings · حجوزاتك' },
    after: [{ text: leadAr, dir: 'rtl' }],
  })

  return { subject, html, text }
}

/** Sends, and never throws - it runs from a hook after the write. */
export async function sendVenueCancellation({
  payload,
  to,
  ...rest
}: VenueCancellationArgs): Promise<boolean> {
  const content = venueCancellationContent(rest)

  try {
    await payload.sendEmail({
      to,
      subject: content.subject,
      html: content.html,
      text: content.text,
    })
    return true
  } catch (error) {
    await reportError(error, {
      source: 'booking.venue-cancellation',
      extra: { reference: rest.reference },
    })
    return false
  }
}

/** Every partner address for a listing. */
export async function venueOwnerEmails(
  payload: Payload,
  businessId: number | string,
): Promise<string[]> {
  const owners = await payload.find({
    collection: 'business-users',
    where: { businesses: { in: [businessId] } },
    limit: 20,
    depth: 0,
    overrideAccess: true,
  })
  return owners.docs
    .map((owner) => String((owner as { email?: unknown }).email ?? ''))
    .filter((email) => email.length > 0)
}

/**
 * Tells a business that a guest has just booked.
 *
 * Without it a request waited, unseen, until somebody happened to open the
 * partner dashboard, while the guest waited for an answer that nobody knew
 * was owed. Both languages, for the reason given on the cancellation email.
 */
export interface VenueRequestArgs {
  businessName: string
  guestName: string
  reference: string
  start: Date
  end: Date
  partySize: number
  roomType?: string
  /** The quoted total in USD, when the booking stored a price (Task 7). */
  total?: number
  /** Confirmed straight away by the venue's own auto-confirm setting. */
  confirmed: boolean
  /**
   * A restaurant table (PRD §7, final review): the owner is never shown an
   * end, even for an 'open' table that runs past midnight.
   */
  restaurant?: boolean
  /** A guest house request (10 December 2026): hours the owner has to answer. */
  answerWithinHours?: number
  /**
   * Extra rows before the reference (18 December 2026): a nightlife request
   * lists the night, table, package lines and occasion. Absent for every
   * other kind of booking, whose email is unchanged.
   */
  details?: readonly (readonly [string, string])[]
}

export function venueRequestContent({
  businessName,
  guestName,
  reference,
  start,
  end,
  partySize,
  roomType,
  total,
  confirmed,
  restaurant = false,
  answerWithinHours,
  details,
}: VenueRequestArgs): BookingEmailContent {
  const whenAr = formatWhen(start, 'ar')

  // A request needs an answer; an automatic confirmation is only news.
  // A guest house request has an answer window (10 December 2026).
  const windowEn =
    !confirmed && answerWithinHours
      ? ' Respond before the request deadline: after that, the request expires automatically.'
      : ''
  const windowAr =
    !confirmed && answerWithinHours
      ? ' يرجى الرد قبل انتهاء مهلة الطلب: بعد ذلك تنتهي صلاحية الطلب تلقائيًا.'
      : ''
  const leadEn = confirmed
    ? `New booking at ${businessName}. It was confirmed automatically, so the guest already has their confirmation.`
    : `New booking request at ${businessName}. The guest is waiting for your answer: accept or decline it from your bookings.${windowEn}`
  const leadAr = confirmed
    ? `حجز جديد في ${businessName}. تم تأكيده تلقائيًا وقد استلم الضيف التأكيد.`
    : `طلب حجز جديد في ${businessName}. الضيف بانتظار ردّك: اقبله أو ارفضه من صفحة حجوزاتك.${windowAr}`

  // A hotel or guest house stay: check-in, check-out and nights (10 December 2026).
  const stay = restaurant ? null : venueStayFacts(start, end)
  const rows: [string, string][] = [
    ['Guest', guestName || 'Guest'],
    ...(stay
      ? stay.rows
      : ([
          ['When', formatWhen(start, 'en')],
          // A rental over several days; a table never shows "until" (PRD §7),
          // not even an 'open' one past midnight.
          ...(!restaurant && beirutDay(end) !== beirutDay(start)
            ? ([['Until', formatWhen(end, 'en')]] as [string, string][])
            : []),
        ] as [string, string][])),
    ['People', String(partySize)],
    ...(roomType ? ([['Room', roomType]] as [string, string][]) : []),
    ...(details ?? []).map(([label, value]): [string, string] => [label, value]),
    ...(hasTotal(total) ? ([['Total', formatUsd(total)]] as [string, string][]) : []),
    ['Reference', reference],
  ]

  return venueEmail({
    subject: confirmed ? `New booking - ${reference}` : `New booking request - ${reference}`,
    heading: confirmed ? 'New booking' : 'New booking request',
    leadEn,
    leadAr,
    rows,
    detailAr: stay
      ? [...stay.ar, `عدد الأشخاص: ${partySize}`, `رقم الحجز: ${reference}`]
      : [
          `${whenAr} - ${partySize}`,
          ...(details ?? []).map(([label, value]) => `${label}: ${value}`),
          reference,
        ],
    // Straight to the requests waiting for an answer.
    link: confirmed
      ? `${siteOrigin()}/partner`
      : `${siteOrigin()}/partner?status=pending&window=all`,
  })
}

/**
 * Emails every partner of the listing about a new booking. Never throws, and
 * returns how many messages went out.
 *
 * A listing with no partner account gets nothing and that is not an error:
 * those are answered by the team from the admin (see notifyBookingStatus).
 */
export async function notifyVenueOfBooking({
  payload,
  businessId,
  ...rest
}: VenueRequestArgs & { payload: Payload; businessId: number | string }): Promise<number> {
  try {
    const recipients = await venueOwnerEmails(payload, businessId)
    if (recipients.length === 0) return 0

    const content = venueRequestContent(rest)
    let sent = 0
    for (const to of recipients) {
      try {
        await payload.sendEmail({
          to,
          subject: content.subject,
          html: content.html,
          text: content.text,
        })
        sent += 1
      } catch (error) {
        await reportError(error, {
          source: 'booking.venue-request',
          extra: { reference: rest.reference },
        })
      }
    }
    return sent
  } catch (error) {
    await reportError(error, {
      source: 'booking.venue-request',
      extra: { reference: rest.reference },
    })
    return 0
  }
}

/**
 * The reminder a venue gets when a hotel or guest-house request has waited
 * 24 hours (lib/stay-requests). Same two languages and layout as the request
 * email; says when the request will be released if nobody answers.
 */
export interface VenueReminderArgs {
  businessName: string
  guestName: string
  reference: string
  start: Date
  end: Date
  partySize: number
  roomType?: string
  /** When the request is declined for lack of an answer. */
  releaseAt: Date
}

export function venueReminderContent({
  businessName,
  guestName,
  reference,
  start,
  end,
  partySize,
  roomType,
  releaseAt,
}: VenueReminderArgs): BookingEmailContent {
  const releaseEn = formatWhen(releaseAt, 'en')
  const releaseAr = formatWhen(releaseAt, 'ar')
  return venueEmail({
    subject: `Still waiting for your answer - ${reference}`,
    heading: 'A booking request is waiting for you',
    leadEn: `A guest asked to stay at ${businessName} and has not had an answer yet. The rooms are held for them. Accept or decline from your bookings; if nobody answers, the request is declined on ${releaseEn} and the rooms go back on sale.`,
    leadAr: `طلب ضيف الإقامة في ${businessName} وما زال بانتظار ردّك. الغرف محجوزة له. اقبل الطلب أو ارفضه من صفحة حجوزاتك؛ وإن لم يتم الرد، يُرفض الطلب في ${releaseAr} وتعود الغرف للبيع.`,
    rows: [
      ['Guest', guestName || 'Guest'],
      ['Arrival', formatWhen(start, 'en')],
      ['Departure', formatWhen(end, 'en')],
      ['People', String(partySize)],
      ...(roomType ? ([['Room', roomType]] as [string, string][]) : []),
      ['Reference', reference],
    ],
    detailAr: [`${formatWhen(start, 'ar')} - ${partySize}`, reference],
    link: `${siteOrigin()}/partner?status=pending&window=all`,
  })
}

/** Emails every partner of the listing the reminder. Never throws; returns how many went out. */
export async function remindVenueOfRequest({
  payload,
  businessId,
  ...rest
}: VenueReminderArgs & { payload: Payload; businessId: number | string }): Promise<number> {
  try {
    const recipients = await venueOwnerEmails(payload, businessId)
    if (recipients.length === 0) return 0
    const content = venueReminderContent(rest)
    let sent = 0
    for (const to of recipients) {
      try {
        await payload.sendEmail({
          to,
          subject: content.subject,
          html: content.html,
          text: content.text,
        })
        sent += 1
      } catch (error) {
        await reportError(error, {
          source: 'booking.venue-reminder',
          extra: { reference: rest.reference },
        })
      }
    }
    return sent
  } catch (error) {
    await reportError(error, {
      source: 'booking.venue-reminder',
      extra: { reference: rest.reference },
    })
    return 0
  }
}
