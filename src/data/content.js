export const packages = [
  {
    id: 'foundation',
    price: 2500,
    accent: 'sage',
    popular: false
  },
  {
    id: 'momentum',
    price: 4500,
    accent: 'brass',
    popular: true
  },
  {
    id: 'ascension',
    price: 7500,
    accent: 'plum',
    popular: false
  }
];

export const stats = [
  { value: '320+', key: 'clients' },
  { value: '7', key: 'experience' },
  { value: '4.9/5', key: 'rating' }
];

export const fallbackTransformations = [
  {
    id: 'nour',
    name: 'Nour',
    duration: '12 weeks',
    packageId: 'Momentum',
    caption: 'Moved from late-night stress eating to a steady training and meal rhythm.',
    beforePath: 'public/transformations/nour-before.jpg',
    afterPath: 'public/transformations/nour-after.jpg'
  },
  {
    id: 'omar',
    name: 'Omar',
    duration: '16 weeks',
    packageId: 'Ascension',
    caption: 'Rebuilt morning structure while balancing a demanding sales role.',
    beforePath: 'public/transformations/omar-before.jpg',
    afterPath: 'public/transformations/omar-after.jpg'
  },
  {
    id: 'laila',
    name: 'Laila',
    duration: '10 weeks',
    packageId: 'Foundation',
    caption: 'Created a realistic walking, protein, and journaling routine after burnout.',
    beforePath: 'public/transformations/laila-before.jpg',
    afterPath: 'public/transformations/laila-after.jpg'
  }
];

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

export const paymentMethods = ['instapay', 'fawry', 'card', 'paypal'];

// TODO: Malek — replace these placeholder values with your real payment details.
export const paymentDetails = {
  instapay: { label: 'InstaPay number', value: '01104273104' },
  fawry: { label: 'Fawry code', value: '000000' },
  card: { label: 'Card number', value: '0000 0000 0000 0000' },
  paypal: { label: 'PayPal.me link', value: 'paypal.me/malekcoaching' }
};

export const contactInfo = {
  whatsappNumber: '+201149470271',
  whatsappLink: 'https://wa.me/201149470271',
  instagramHandle: 'c0avh.malek',
  instagramLink: 'https://instagram.com/c0avh.malek',
  facebookHandle: 'malek.tarek.449331',
  facebookLink: 'https://facebook.com/malek.tarek.449331'
};
