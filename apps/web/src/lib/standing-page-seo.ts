import type { Locale } from '@vardenia/i18n'
import type { ContentPageSlug } from './pages'
import { buildMetadata } from './seo'

// Search titles can be more specific than the short labels in the navigation.
type Copy = Record<ContentPageSlug, readonly [title: string, description: string]>

const copy: Record<Locale, Copy> = {
  en: {
    about: [
      'About Vardenia | Lebanon Travel Magazine & Directory',
      'See how Vardenia connects its print travel magazine to an online guide to Lebanon. Scan a QR code to find a place, get directions or check booking options.',
    ],
    contact: [
      'Contact us about bookings, listings or the magazine',
      'Send the Vardenia team a question about a booking in Lebanon, a business listing or a printed issue of the magazine.',
    ],
    faq: [
      'FAQs about bookings, listings and the magazine',
      'Learn how to book a stay or a table in Lebanon, scan a magazine QR code or apply for a Vardenia business listing.',
    ],
    'add-your-business': [
      'List your business in Lebanon’s travel directory',
      'See how to apply for a listing in Vardenia’s online directory or print magazine for Lebanon. Find out which details and photos to prepare.',
    ],
  },
  ar: {
    about: [
      'عن فاردينيا | مجلة سياحية ودليل للأماكن في لبنان',
      'تعرّف إلى مجلة فاردينيا المطبوعة ودليلها الإلكتروني للبنان. امسح رمز QR بجانب اسم المكان لمعرفة موقعه وخيارات الحجز.',
    ],
    contact: [
      'تواصل معنا بشأن الحجوزات وإدراج الأعمال والمجلة',
      'راسل فريق فاردينيا للاستفسار عن حجز في لبنان أو إدراج مؤسستك في الدليل أو أحد أعداد المجلة المطبوعة.',
    ],
    faq: [
      'أسئلة شائعة عن الحجوزات والدليل والمجلة',
      'تعرّف إلى كيفية حجز إقامة أو طاولة في لبنان، واستخدام رموز QR في المجلة، وتقديم طلب لإدراج مؤسستك في دليل فاردينيا.',
    ],
    'add-your-business': [
      'أضف مؤسستك إلى دليل لبنان السياحي',
      'تعرّف إلى خطوات تقديم طلب للظهور في دليل فاردينيا الإلكتروني أو مجلتها المطبوعة، وما تحتاج إلى تحضيره من صور ومعلومات.',
    ],
  },
  fr: {
    about: [
      'À propos de Vardenia | Magazine et guide du Liban',
      'Découvrez le magazine de voyage Vardenia et son annuaire du Liban. Scannez un code QR pour localiser une adresse et consulter les options de réservation.',
    ],
    contact: [
      'Contact pour les réservations, les fiches et le magazine',
      'Écrivez à Vardenia au sujet d’une réservation au Liban, de la fiche de votre établissement ou d’un numéro du magazine.',
    ],
    faq: [
      'Questions sur les réservations, l’annuaire et le magazine',
      'Comment réserver une table ou un séjour au Liban, scanner les codes QR du magazine ou inscrire votre établissement dans l’annuaire Vardenia ?',
    ],
    'add-your-business': [
      'Inscrire votre établissement au guide du Liban',
      'Découvrez comment proposer votre établissement à l’annuaire en ligne ou au magazine de Vardenia et quelles photos et informations préparer.',
    ],
  },
  es: {
    about: [
      'Acerca de Vardenia | Revista y guía del Líbano',
      'Descubre la revista de viajes y el directorio del Líbano de Vardenia. Escanea un código QR para ver la ubicación y las opciones de reserva.',
    ],
    contact: [
      'Contacto para reservas, fichas y revista',
      'Escribe a Vardenia sobre una reserva en el Líbano, la ficha de tu negocio o un número de la revista impresa.',
    ],
    faq: [
      'Preguntas sobre reservas, directorio y revista',
      'Consulta cómo reservar alojamiento o una mesa en el Líbano, escanear un código QR de la revista o solicitar una ficha en el directorio de Vardenia.',
    ],
    'add-your-business': [
      'Añade tu negocio a la guía turística del Líbano',
      'Consulta cómo solicitar la inclusión de tu negocio en el directorio digital o la revista impresa de Vardenia y qué datos y fotos preparar.',
    ],
  },
  pt: {
    about: [
      'Sobre a Vardenia | Revista e guia do Líbano',
      'Conheça a revista de viagens e o diretório do Líbano da Vardenia. Leia o código QR para ver a localização e as opções de reserva.',
    ],
    contact: [
      'Contato sobre reservas, cadastros e a revista',
      'Fale com a equipe da Vardenia sobre uma reserva no Líbano, o cadastro da sua empresa ou uma edição da revista impressa.',
    ],
    faq: [
      'Dúvidas sobre reservas, diretório e revista',
      'Saiba como reservar uma estadia ou uma mesa no Líbano, ler os códigos QR da revista ou solicitar o cadastro da sua empresa na Vardenia.',
    ],
    'add-your-business': [
      'Cadastre sua empresa no guia turístico do Líbano',
      'Veja como solicitar a inclusão da sua empresa no diretório online ou na revista impressa da Vardenia e quais fotos e informações preparar.',
    ],
  },
  ru: {
    about: [
      'О Vardenia | Журнал и путеводитель по Ливану',
      'Узнайте, как связаны журнал Vardenia и онлайн-каталог Ливана. Отсканируйте QR-код в журнале, чтобы увидеть адрес и варианты бронирования.',
    ],
    contact: [
      'Связаться с редакцией по вопросам бронирования и публикаций',
      'Напишите команде Vardenia о бронировании в Ливане, карточке вашего заведения или печатном выпуске журнала.',
    ],
    faq: [
      'Вопросы о бронировании, каталоге и журнале',
      'Как забронировать номер или столик в Ливане, воспользоваться QR-кодом из журнала или подать заявку на размещение в каталоге Vardenia.',
    ],
    'add-your-business': [
      'Добавить заведение в путеводитель по Ливану',
      'Узнайте, как подать заявку на размещение в онлайн-каталоге или печатном журнале Vardenia и какие сведения и фотографии подготовить.',
    ],
  },
  zh: {
    about: [
      '关于 Vardenia | 黎巴嫩旅行杂志与在线指南',
      '了解 Vardenia 纸质旅行杂志和黎巴嫩在线指南。扫描杂志上的二维码，查看地点和预订选项。',
    ],
    contact: [
      '联系我们咨询预订、商户信息或杂志',
      '如有关于黎巴嫩预订、商户页面或纸质杂志的问题，请联系 Vardenia 团队。',
    ],
    faq: [
      '预订、商户名录与杂志常见问题',
      '了解如何在黎巴嫩预订住宿或餐桌、扫描杂志中的二维码，以及申请加入 Vardenia 商户名录。',
    ],
    'add-your-business': [
      '将您的商户加入黎巴嫩旅游指南',
      '了解如何申请在 Vardenia 在线名录或纸质杂志上展示您的商户，以及需要准备哪些资料和照片。',
    ],
  },
  hi: {
    about: [
      'Vardenia के बारे में | लेबनान की यात्रा पत्रिका और गाइड',
      'Vardenia की यात्रा पत्रिका और लेबनान की ऑनलाइन डायरेक्टरी के बारे में जानें। जगह और बुकिंग के विकल्प देखने के लिए पत्रिका का QR कोड स्कैन करें।',
    ],
    contact: [
      'बुकिंग, लिस्टिंग और पत्रिका के लिए संपर्क करें',
      'लेबनान में बुकिंग, अपने व्यवसाय की लिस्टिंग या पत्रिका के किसी अंक के बारे में Vardenia की टीम को लिखें।',
    ],
    faq: [
      'बुकिंग, डायरेक्टरी और पत्रिका से जुड़े सवाल',
      'जानें कि लेबनान में कमरा या टेबल कैसे बुक करें, पत्रिका का QR कोड कैसे स्कैन करें और Vardenia में लिस्टिंग के लिए आवेदन कैसे करें।',
    ],
    'add-your-business': [
      'लेबनान की यात्रा गाइड में अपना व्यवसाय जोड़ें',
      'Vardenia की ऑनलाइन डायरेक्टरी या छपी पत्रिका में शामिल होने की आवेदन प्रक्रिया जानें। देखें कि कौन सी जानकारी और तस्वीरें तैयार रखनी हैं।',
    ],
  },
  bn: {
    about: [
      'Vardenia সম্পর্কে | লেবাননের ভ্রমণপত্রিকা ও গাইড',
      'Vardenia-র ভ্রমণপত্রিকা ও লেবাননের অনলাইন ডিরেক্টরি সম্পর্কে জানুন। ঠিকানা ও বুকিংয়ের সুযোগ দেখতে পত্রিকার QR কোড স্ক্যান করুন।',
    ],
    contact: [
      'বুকিং, তালিকাভুক্তি ও পত্রিকা নিয়ে যোগাযোগ',
      'লেবাননে বুকিং, আপনার প্রতিষ্ঠানের তথ্য বা পত্রিকার কোনো সংখ্যা নিয়ে প্রশ্ন থাকলে Vardenia-র দলকে লিখুন।',
    ],
    faq: [
      'বুকিং, ডিরেক্টরি ও পত্রিকা নিয়ে সাধারণ প্রশ্ন',
      'লেবাননে ঘর বা টেবিল বুক করা, পত্রিকার QR কোড স্ক্যান করা ও Vardenia-র ডিরেক্টরিতে নাম তোলার জন্য আবেদন করার নিয়ম জানুন।',
    ],
    'add-your-business': [
      'লেবাননের ভ্রমণ গাইডে আপনার প্রতিষ্ঠান যোগ করুন',
      'Vardenia-র অনলাইন ডিরেক্টরি বা ছাপা পত্রিকায় স্থান পেতে কীভাবে আবেদন করবেন এবং কী তথ্য ও ছবি লাগবে তা জানুন।',
    ],
  },
  ur: {
    about: [
      'Vardenia کے بارے میں | لبنان کا سیاحتی رسالہ اور رہنما',
      'Vardenia کے سیاحتی رسالے اور لبنان کی آن لائن ڈائریکٹری کے بارے میں جانیں۔ مقام اور بکنگ کے اختیارات دیکھنے کے لیے رسالے کا QR کوڈ اسکین کریں۔',
    ],
    contact: [
      'بکنگ، اندراج اور رسالے کے بارے میں رابطہ کریں',
      'لبنان میں بکنگ، اپنے کاروبار کے اندراج یا رسالے کے کسی شمارے کے بارے میں Vardenia کی ٹیم کو لکھیں۔',
    ],
    faq: [
      'بکنگ، ڈائریکٹری اور رسالے کے بارے میں عام سوالات',
      'جانیں کہ لبنان میں کمرہ یا میز کیسے بک کریں، رسالے کا QR کوڈ کیسے اسکین کریں اور Vardenia کی ڈائریکٹری میں اندراج کی درخواست کیسے دیں۔',
    ],
    'add-your-business': [
      'لبنان کی سیاحتی گائیڈ میں اپنا کاروبار شامل کریں',
      'Vardenia کی آن لائن ڈائریکٹری یا مطبوعہ رسالے میں جگہ کے لیے درخواست دینے کا طریقہ جانیں اور دیکھیں کہ کون سی معلومات اور تصاویر درکار ہیں۔',
    ],
  },
}

export function standingPageMetadata(slug: ContentPageSlug, locale: Locale) {
  const [title, description] = copy[locale][slug]
  const metadata = buildMetadata({ seo: null, path: `/${slug}`, locale, title, description })
  // The About title already names the publisher in every language.
  if (slug === 'about') metadata.title = { absolute: title }
  return metadata
}
