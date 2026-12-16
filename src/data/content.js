

export const packages = [
  {
    id: 'foundation',
    durationMonths: 1,
    originalPrice: 3200,
    price: 2500,
    accent: 'sage',
    popular: false
  },
  {
    id: 'momentum',
    durationMonths: 3,
    originalPrice: 5500,
    price: 4500,
    accent: 'brass',
    popular: true
  },
  {
    id: 'ascension',
    durationMonths: 6,
    originalPrice: 9000,
    price: 7500,
    accent: 'plum',
    popular: false
  }
];

export const stats = [
  { value: '1500+', key: 'clients' },
  { value: '5+', key: 'experience' },
  { value: '4.9/5', key: 'rating' }
];

// No bundled fallback images: the public gallery is fed live by the admin-managed
// `transformations` Firestore docs (result1/result2/result3). Empty slots simply
// render nothing instead of flashing placeholder images on every load.
export const fallbackTransformations = [];

export const fallbackVideos = [
  {
    id: 'mobility-reset',
    title: '20-minute mobility reset',
    category: 'Movement',
    duration: '20 min',
    storagePath: 'videos/mobility-reset.mp4'
  },
  {
    id: 'meal-anchors',
    title: 'Meal anchors for high-pressure workdays',
    category: 'Nutrition',
    duration: '14 min',
    storagePath: 'videos/meal-anchors.mp4'
  },
  {
    id: 'weekly-review',
    title: 'How to run your Sunday review',
    category: 'Mindset',
    duration: '11 min',
    storagePath: 'videos/weekly-review.mp4'
  }
];

export const paymentMethods = ['instapay', 'vodafone'];

// TODO: Malek — confirm/replace these with your real numbers.
// qr is optional: drop a QR code image in /public and set the filename here (e.g. '/instapay-qr.jpg').
// Leave qr as null if you don't have one yet — the number alone will still show.
export const paymentDetails = {
  instapay: { label: 'InstaPay number', value: '01069917067', qr: '/instapay-qr.jpg' },
  vodafone: { label: 'Vodafone Cash number', value: '01069917067', qr: '/vodafone-qr.jpg' }
};

export const contactInfo = {
  whatsappNumber: '+201132663036',
  whatsappLink: 'https://wa.me/201132663036',
  supportEmail: 'mo7ammedreda2002@gmail.com',
  supportPhone: '+601120893483',
  supportWhatsappLink: 'https://wa.me/601120893483',
  instagramHandle: 'c0ach.malek',
  instagramLink: 'https://instagram.com/c0ach.malek',
  facebookHandle: 'malek.tarek.449331',
  facebookLink: 'https://facebook.com/malek.tarek.449331'
};
