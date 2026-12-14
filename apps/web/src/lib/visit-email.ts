import type { Payload } from 'payload'
import { isLocale, type Locale } from '@vardenia/i18n'
import { siteOrigin } from './auth-email'
import { attendanceToken, reportPageUrl, visitPageUrl } from './attendance'
import { formatWhen } from './booking-email'
import { paragraphText, type EmailParagraph } from './email-content'
import { renderSimpleEmail } from './magazine-email'
import { reportError } from './report'

/**
 * The three emails of the visit-confirmation flow (8 December 2026).
 *
 * - `recorded`: the guest scanned the owner's code. The visit is on record, the
 *   amount paid, a link to report a problem (open 24 hours) and an invitation
 *   to review the place (this replaces the old "you can now write a review"
 *   email, which a scan no longer sends). Says nothing about points.
 * - `auto`: the guest never scanned and the booking was completed after 24
 *   hours at the owner's amount. Tells them to scan next time to earn points.
 * - `no-show`: the venue marked the booking as not attended, with a one-tap
 *   "I did come" that flags it for staff.
 *
 * Every UI language, like the booking emails. Pure content here; `sendVisitEmail`
 * loads the booking and sends. The scan service (recorded) and the auto-complete
 * job (auto) call it; the booking hook calls it for a no-show.
 */

export type VisitEmailKind = 'recorded' | 'auto' | 'no-show'

interface VisitCopy {
  subject: Record<VisitEmailKind, (place: string) => string>
  heading: Record<VisitEmailKind, string>
  intro: Record<VisitEmailKind, (place: string, when: string) => string>
  amount: (amount: string) => string
  referenceLabel: string
  reportLabel: string
  reportNote: string
  /** The linked words inside `reviewNote`. */
  reviewWord: string
  reviewNote: string
  scanNext: string
  noShowAsk: string
  cameLabel: string
  closing: string
}

const COPY: Record<Locale, VisitCopy> = {
  en: {
    subject: {
      recorded: (place) => `Your visit to ${place} was recorded`,
      auto: (place) => `Your booking at ${place} was completed`,
      'no-show': (place) => `${place} marked your booking as not attended`,
    },
    heading: {
      recorded: 'Visit recorded',
      auto: 'Booking completed',
      'no-show': 'Booking marked as not attended',
    },
    intro: {
      recorded: (place, when) => `Your visit to ${place} on ${when} has been recorded.`,
      auto: (place, when) =>
        `You did not scan the QR code for your visit to ${place} on ${when}, so your booking was completed.`,
      'no-show': (place, when) => `${place} marked your booking on ${when} as not attended.`,
    },
    amount: (amount) => `Amount reported by the venue: ${amount}`,
    referenceLabel: 'Reference',
    reportLabel: 'Report a problem',
    reportNote: 'Something wrong? You can report it for 24 hours.',
    reviewWord: 'Write a review',
    reviewNote: 'Write a review of your visit; it helps other travellers choose.',
    scanNext: "Next time, scan the QR code on the owner's screen to earn points.",
    noShowAsk: 'If you attended, please confirm your attendance.',
    cameLabel: 'Confirm attendance',
    closing: 'Thank you.',
  },
  ar: {
    subject: {
      recorded: (place) => `تم تسجيل زيارتك إلى ${place}`,
      auto: (place) => `تم إكمال حجزك في ${place}`,
      'no-show': (place) => `${place} سجّل حجزك على أنه لم يتم الحضور`,
    },
    heading: {
      recorded: 'تم تسجيل الزيارة',
      auto: 'اكتمل الحجز',
      'no-show': 'تم تسجيل الحجز كغير حاضر',
    },
    intro: {
      recorded: (place, when) => `تم تسجيل زيارتك إلى ${place} بتاريخ ${when}.`,
      auto: (place, when) =>
        `لم تقم بمسح رمز QR لزيارتك إلى ${place} بتاريخ ${when}، لذلك تم إكمال حجزك.`,
      'no-show': (place, when) => `${place} سجّل أنك لم تحضر حجزك بتاريخ ${when}.`,
    },
    amount: (amount) => `المبلغ الذي أبلغ عنه المكان: ${amount}`,
    referenceLabel: 'المرجع',
    reportLabel: 'الإبلاغ عن مشكلة',
    reportNote: 'هل هناك خطأ؟ يمكنك الإبلاغ عنه خلال 24 ساعة.',
    reviewWord: 'اكتب تقييمًا',
    reviewNote: 'اكتب تقييمًا لزيارتك؛ فهو يساعد المسافرين الآخرين على الاختيار.',
    scanNext: 'في المرة القادمة، امسح رمز QR الظاهر على شاشة صاحب المكان لتكسب النقاط.',
    noShowAsk: 'إذا كنت قد حضرت، يرجى تأكيد حضورك.',
    cameLabel: 'تأكيد الحضور',
    closing: 'شكرًا لك.',
  },
  fr: {
    subject: {
      recorded: (place) => `Votre visite chez ${place} est enregistrée`,
      auto: (place) => `Votre réservation chez ${place} est terminée`,
      'no-show': (place) => `${place} a signalé votre réservation comme non honorée`,
    },
    heading: {
      recorded: 'Visite enregistrée',
      auto: 'Réservation terminée',
      'no-show': 'Réservation marquée comme non honorée',
    },
    intro: {
      recorded: (place, when) => `Votre visite chez ${place} le ${when} a bien été enregistrée.`,
      auto: (place, when) =>
        `Vous n'avez pas scanné le code QR pour votre visite chez ${place} le ${when} ; votre réservation a donc été terminée.`,
      'no-show': (place, when) =>
        `${place} a indiqué que vous ne vous êtes pas présenté pour votre réservation du ${when}.`,
    },
    amount: (amount) => `Montant payé : ${amount}`,
    referenceLabel: 'Référence',
    reportLabel: 'Signaler un problème',
    reportNote: 'Un souci ? Vous pouvez le signaler pendant 24 heures.',
    reviewWord: 'Laissez un avis',
    reviewNote: 'Laissez un avis sur votre visite ; cela aide les autres voyageurs à choisir.',
    scanNext:
      "La prochaine fois, scannez le code QR affiché sur l'écran du propriétaire pour gagner des points.",
    noShowAsk: "Si vous êtes bien venu, dites-le-nous d'un seul geste.",
    cameLabel: 'Je suis bien venu',
    closing: 'Merci.',
  },
  es: {
    subject: {
      recorded: (place) => `Tu visita a ${place} quedó registrada`,
      auto: (place) => `Tu reserva en ${place} se ha completado`,
      'no-show': (place) => `${place} marcó tu reserva como no asistida`,
    },
    heading: {
      recorded: 'Visita registrada',
      auto: 'Reserva completada',
      'no-show': 'Reserva marcada como no asistida',
    },
    intro: {
      recorded: (place, when) => `Tu visita a ${place} el ${when} quedó registrada.`,
      auto: (place, when) =>
        `No escaneaste el código QR de tu visita a ${place} el ${when}, así que tu reserva se ha completado.`,
      'no-show': (place, when) => `${place} marcó tu reserva del ${when} como no asistida.`,
    },
    amount: (amount) => `Importe pagado: ${amount}`,
    referenceLabel: 'Referencia',
    reportLabel: 'Informar de un problema',
    reportNote: '¿Algo no cuadra? Puedes informarlo durante 24 horas.',
    reviewWord: 'Escribe una reseña',
    reviewNote: 'Escribe una reseña de tu visita; ayuda a otros viajeros a elegir.',
    scanNext:
      'La próxima vez, escanea el código QR de la pantalla del propietario para ganar puntos.',
    noShowAsk: 'Si sí fuiste, avísanos con un solo toque.',
    cameLabel: 'Sí fui',
    closing: 'Gracias.',
  },
  pt: {
    subject: {
      recorded: (place) => `A sua visita a ${place} foi registada`,
      auto: (place) => `A sua reserva em ${place} foi concluída`,
      'no-show': (place) => `${place} marcou a sua reserva como não comparecida`,
    },
    heading: {
      recorded: 'Visita registada',
      auto: 'Reserva concluída',
      'no-show': 'Reserva marcada como não comparecida',
    },
    intro: {
      recorded: (place, when) => `A sua visita a ${place} em ${when} foi registada.`,
      auto: (place, when) =>
        `Não digitalizou o código QR da sua visita a ${place} em ${when}, por isso a sua reserva foi concluída.`,
      'no-show': (place, when) => `${place} marcou a sua reserva de ${when} como não comparecida.`,
    },
    amount: (amount) => `Valor pago: ${amount}`,
    referenceLabel: 'Referência',
    reportLabel: 'Comunicar um problema',
    reportNote: 'Algo errado? Pode comunicá-lo durante 24 horas.',
    reviewWord: 'Escreva uma avaliação',
    reviewNote: 'Escreva uma avaliação da sua visita; ajuda outros viajantes a escolher.',
    scanNext: 'Da próxima vez, digitalize o código QR no ecrã do proprietário para ganhar pontos.',
    noShowAsk: 'Se compareceu, diga-nos com um só toque.',
    cameLabel: 'Eu compareci',
    closing: 'Obrigado.',
  },
  ru: {
    subject: {
      recorded: (place) => `Ваш визит в ${place} зарегистрирован`,
      auto: (place) => `Ваше бронирование в ${place} завершено`,
      'no-show': (place) => `${place} отметил, что вы не пришли по бронированию`,
    },
    heading: {
      recorded: 'Визит зарегистрирован',
      auto: 'Бронирование завершено',
      'no-show': 'Бронирование отмечено как непосещённое',
    },
    intro: {
      recorded: (place, when) => `Ваш визит в ${place} (${when}) зарегистрирован.`,
      auto: (place, when) =>
        `Вы не отсканировали QR-код для визита в ${place} (${when}), поэтому бронирование было завершено.`,
      'no-show': (place, when) => `${place} отметил, что вы не пришли по бронированию на ${when}.`,
    },
    amount: (amount) => `Оплаченная сумма: ${amount}`,
    referenceLabel: 'Номер',
    reportLabel: 'Сообщить о проблеме',
    reportNote: 'Что-то не так? Вы можете сообщить об этом в течение 24 часов.',
    reviewWord: 'Оставьте отзыв',
    reviewNote: 'Оставьте отзыв о визите; это помогает другим путешественникам сделать выбор.',
    scanNext: 'В следующий раз отсканируйте QR-код на экране владельца, чтобы получить баллы.',
    noShowAsk: 'Если вы всё же приходили, сообщите нам одним нажатием.',
    cameLabel: 'Я приходил',
    closing: 'Спасибо.',
  },
  zh: {
    subject: {
      recorded: (place) => `您在${place}的到访已记录`,
      auto: (place) => `您在${place}的预订已完成`,
      'no-show': (place) => `${place}将您的预订标记为未到店`,
    },
    heading: {
      recorded: '到访已记录',
      auto: '预订已完成',
      'no-show': '预订被标记为未到店',
    },
    intro: {
      recorded: (place, when) => `您于${when}在${place}的到访已记录。`,
      auto: (place, when) => `您没有扫描${place}（${when}）到访的二维码，因此您的预订已完成。`,
      'no-show': (place, when) => `${place}已将您${when}的预订标记为未到店。`,
    },
    amount: (amount) => `支付金额：${amount}`,
    referenceLabel: '预订编号',
    reportLabel: '报告问题',
    reportNote: '有问题？您可以在 24 小时内报告。',
    reviewWord: '撰写评价',
    reviewNote: '撰写评价，分享您的体验，帮助其他旅行者做出选择。',
    scanNext: '下次请扫描店主屏幕上的二维码以赚取积分。',
    noShowAsk: '如果您确实到了，请点击一下告诉我们。',
    cameLabel: '我到了',
    closing: '谢谢。',
  },
  hi: {
    subject: {
      recorded: (place) => `${place} में आपकी विज़िट दर्ज हो गई`,
      auto: (place) => `${place} में आपकी बुकिंग पूरी हो गई`,
      'no-show': (place) => `${place} ने आपकी बुकिंग को "उपस्थित नहीं" दर्ज किया`,
    },
    heading: {
      recorded: 'विज़िट दर्ज हुई',
      auto: 'बुकिंग पूरी हुई',
      'no-show': 'बुकिंग "उपस्थित नहीं" दर्ज की गई',
    },
    intro: {
      recorded: (place, when) => `${when} को ${place} में आपकी विज़िट दर्ज कर ली गई है।`,
      auto: (place, when) =>
        `आपने ${place} में ${when} की विज़िट के लिए QR कोड स्कैन नहीं किया, इसलिए आपकी बुकिंग पूरी कर दी गई।`,
      'no-show': (place, when) =>
        `${place} ने ${when} की आपकी बुकिंग को "उपस्थित नहीं" दर्ज किया है।`,
    },
    amount: (amount) => `चुकाई गई राशि: ${amount}`,
    referenceLabel: 'संदर्भ',
    reportLabel: 'समस्या बताएँ',
    reportNote: 'कुछ गलत है? आप 24 घंटे तक इसकी सूचना दे सकते हैं।',
    reviewWord: 'समीक्षा लिखें',
    reviewNote: 'अपनी विज़िट की समीक्षा लिखें; इससे दूसरे यात्रियों को चुनने में मदद मिलती है।',
    scanNext: 'अगली बार पॉइंट कमाने के लिए मालिक की स्क्रीन पर दिख रहा QR कोड स्कैन करें।',
    noShowAsk: 'अगर आप आए थे, तो एक टैप से हमें बताएँ।',
    cameLabel: 'मैं आया था',
    closing: 'धन्यवाद।',
  },
  bn: {
    subject: {
      recorded: (place) => `${place}-এ আপনার ভিজিট নথিভুক্ত হয়েছে`,
      auto: (place) => `${place}-এ আপনার বুকিং সম্পূর্ণ হয়েছে`,
      'no-show': (place) => `${place} আপনার বুকিংকে অনুপস্থিত হিসেবে চিহ্নিত করেছে`,
    },
    heading: {
      recorded: 'ভিজিট নথিভুক্ত হয়েছে',
      auto: 'বুকিং সম্পূর্ণ হয়েছে',
      'no-show': 'বুকিং অনুপস্থিত হিসেবে চিহ্নিত',
    },
    intro: {
      recorded: (place, when) => `${when} সময়ে ${place}-এ আপনার ভিজিট নথিভুক্ত করা হয়েছে।`,
      auto: (place, when) =>
        `আপনি ${place}-এ ${when} সময়ের ভিজিটের QR কোড স্ক্যান করেননি, তাই আপনার বুকিং সম্পূর্ণ করা হয়েছে।`,
      'no-show': (place, when) =>
        `${place} ${when} সময়ের আপনার বুকিংকে অনুপস্থিত হিসেবে চিহ্নিত করেছে।`,
    },
    amount: (amount) => `পরিশোধিত অর্থ: ${amount}`,
    referenceLabel: 'রেফারেন্স',
    reportLabel: 'সমস্যা জানান',
    reportNote: 'কিছু ভুল আছে? আপনি 24 ঘণ্টার মধ্যে জানাতে পারেন।',
    reviewWord: 'রিভিউ লিখুন',
    reviewNote: 'আপনার ভিজিটের রিভিউ লিখুন; এতে অন্য ভ্রমণকারীদের বেছে নিতে সুবিধা হয়।',
    scanNext: 'পরেরবার পয়েন্ট পেতে মালিকের স্ক্রিনে থাকা QR কোড স্ক্যান করুন।',
    noShowAsk: 'আপনি এসে থাকলে এক ট্যাপে আমাদের জানান।',
    cameLabel: 'আমি এসেছিলাম',
    closing: 'ধন্যবাদ।',
  },
  ur: {
    subject: {
      recorded: (place) => `${place} میں آپ کی وزٹ درج ہو گئی`,
      auto: (place) => `${place} میں آپ کی بکنگ مکمل ہو گئی`,
      'no-show': (place) => `${place} نے آپ کی بکنگ کو غیر حاضر درج کیا`,
    },
    heading: {
      recorded: 'وزٹ درج ہو گئی',
      auto: 'بکنگ مکمل ہو گئی',
      'no-show': 'بکنگ غیر حاضر درج کی گئی',
    },
    intro: {
      recorded: (place, when) => `${when} کو ${place} میں آپ کی وزٹ درج کر لی گئی ہے۔`,
      auto: (place, when) =>
        `آپ نے ${place} میں ${when} کی وزٹ کا QR کوڈ اسکین نہیں کیا، اس لیے آپ کی بکنگ مکمل کر دی گئی۔`,
      'no-show': (place, when) => `${place} نے ${when} کی آپ کی بکنگ کو غیر حاضر درج کیا ہے۔`,
    },
    amount: (amount) => `ادا کی گئی رقم: ${amount}`,
    referenceLabel: 'حوالہ',
    reportLabel: 'مسئلہ بتائیں',
    reportNote: 'کچھ غلط ہے؟ آپ 24 گھنٹے تک اس کی اطلاع دے سکتے ہیں۔',
    reviewWord: 'جائزہ لکھیں',
    reviewNote: 'اپنی وزٹ کا جائزہ لکھیں؛ اس سے دوسرے مسافروں کو انتخاب میں مدد ملتی ہے۔',
    scanNext: 'اگلی بار پوائنٹس کمانے کے لیے مالک کی اسکرین پر موجود QR کوڈ اسکین کریں۔',
    noShowAsk: 'اگر آپ آئے تھے تو ایک ٹیپ سے ہمیں بتائیں۔',
    cameLabel: 'میں آیا تھا',
    closing: 'شکریہ۔',
  },
}

export interface VisitEmailArgs {
  locale: Locale
  /** The guest's name, for the greeting; the greeting is left out when absent. */
  name?: string
  place: string
  when: Date
  /** USD, as the owner entered it. */
  amount?: number
  /** `recorded` and `auto`: the page to report a problem (valid 24 hours). */
  reportUrl?: string
  /** `recorded`: the place's page, where the visit can now be reviewed. */
  reviewUrl?: string
  /** `no-show`: the one-tap "I did come" page. */
  cameUrl?: string
  reference: string
}

/**
 * The place's directory page at its reviews, in the guest's language. Undefined
 * when the listing or its slug cannot be read, so the line is simply left out.
 */
export function reviewPageUrl(business: unknown, locale: Locale): string | undefined {
  const slug = (business as { slug?: unknown } | null)?.slug
  if (typeof slug !== 'string' || !slug) return undefined
  const prefix = locale === 'en' ? '' : `/${locale}`
  return `${siteOrigin()}${prefix}/directory/${slug}#reviews`
}

const usd = (amount: number) => `$${amount.toFixed(2)}`

/** Pure, so the wording is tested. */
export function visitEmailContent(
  kind: VisitEmailKind,
  { locale, name, place, when, amount, reportUrl, reviewUrl, cameUrl, reference }: VisitEmailArgs,
): { subject: string; html: string; text: string } {
  const copy = COPY[locale] ?? COPY.en
  const intro = copy.intro[kind](place, formatWhen(when, locale))
  const hasAmount = kind !== 'no-show' && typeof amount === 'number' && Number.isFinite(amount)

  const paragraphs: string[] = [...(name ? [`${name},`] : []), intro]
  if (hasAmount) paragraphs.push(copy.amount(usd(amount as number)))

  let link: { href: string; label: string } | undefined
  const after: EmailParagraph[] = []
  if (kind === 'no-show') {
    if (cameUrl) link = { href: cameUrl, label: copy.cameLabel }
    after.push(copy.noShowAsk)
  } else {
    if (kind === 'auto') after.push(copy.scanNext)
    if (kind === 'recorded' && reviewUrl) {
      after.push({ text: copy.reviewNote, link: { href: reviewUrl, word: copy.reviewWord } })
    }
    if (reportUrl) link = { href: reportUrl, label: copy.reportLabel }
    after.push(copy.reportNote)
  }
  after.push(copy.closing)

  const text = [
    copy.heading[kind],
    '',
    ...paragraphs.flatMap((p) => [p, '']),
    `${copy.referenceLabel}: ${reference}`,
    '',
    ...(link ? [`${link.label}: ${link.href}`, ''] : []),
    ...after.flatMap((p) => [paragraphText(p), '']),
    'Vardenia',
  ].join('\n')

  const { html } = renderSimpleEmail({
    locale,
    heading: copy.heading[kind],
    paragraphs,
    rows: [[copy.referenceLabel, reference]],
    link,
    after,
  })

  return { subject: copy.subject[kind](place), html, text }
}

const idOf = (value: unknown): number | string | null => {
  if (typeof value === 'number' || typeof value === 'string') return value
  const id = (value as { id?: unknown } | null)?.id
  return typeof id === 'number' || typeof id === 'string' ? id : null
}

/**
 * Loads the booking and its guest, builds the signed links and sends one email.
 * Never throws, so a mail failure cannot undo the completion or the no-show that
 * already happened; every failure goes to `reportError`.
 *
 * Read with access overridden: it runs as the guest scanning, a business owner,
 * the job, or staff, and most of those may not read the customer.
 */
export async function sendVisitEmail(
  payload: Payload,
  bookingId: number,
  kind: VisitEmailKind,
): Promise<void> {
  try {
    const booking = (await payload.findByID({
      collection: 'bookings',
      id: bookingId,
      depth: 0,
      overrideAccess: true,
    })) as unknown as {
      business?: unknown
      customer?: unknown
      reference?: string
      start?: string
      locale?: string
      amount?: number | null
    }

    const customerId = idOf(booking.customer)
    if (customerId === null) return
    const customer = (await payload.findByID({
      collection: 'customers',
      id: customerId,
      depth: 0,
      overrideAccess: true,
    })) as unknown as { email?: unknown; name?: unknown }
    const to = String(customer.email ?? '')
    if (!to) return

    const when = new Date(String(booking.start))
    if (Number.isNaN(when.getTime())) return

    const businessId = idOf(booking.business)
    const business =
      businessId === null
        ? null
        : await payload
            .findByID({ collection: 'businesses', id: businessId, depth: 0, overrideAccess: true })
            .catch(() => null)

    const locale: Locale = isLocale(String(booking.locale ?? ''))
      ? (booking.locale as Locale)
      : 'en'
    const token = attendanceToken(bookingId)

    const mail = visitEmailContent(kind, {
      locale,
      name: String(customer.name ?? '') || undefined,
      place: String((business as { name?: unknown } | null)?.name ?? '') || 'Vardenia',
      when,
      amount: typeof booking.amount === 'number' ? booking.amount : undefined,
      reportUrl: kind === 'no-show' ? undefined : reportPageUrl(token, locale),
      reviewUrl: kind === 'recorded' ? reviewPageUrl(business, locale) : undefined,
      cameUrl: kind === 'no-show' ? visitPageUrl(token, locale, 'came') : undefined,
      reference: String(booking.reference ?? ''),
    })

    await payload.sendEmail({ to, subject: mail.subject, html: mail.html, text: mail.text })
  } catch (error) {
    await reportError(error, { source: 'booking.visit-email', extra: { booking: bookingId, kind } })
  }
}
