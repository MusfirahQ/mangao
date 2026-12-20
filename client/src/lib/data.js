// Fixed lists used by the interface. Stores and products come from the API (MongoDB).

/* Images: a photo (when online and enabled) with an emoji illustration as the fallback. */
const UNSPLASH = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=640&q=70`;

export const IMAGES = {
  pizza:        { photo: UNSPLASH('1513104890138-7c749659a591'), emoji: '🍕' },
  pizza2:       { photo: UNSPLASH('1565299624946-b28f40a0ae38'), emoji: '🍕' },
  burger:       { photo: UNSPLASH('1568901346375-23c9450c58cd'), emoji: '🍔' },
  burger2:      { photo: UNSPLASH('1550547660-d9450f859349'), emoji: '🍔' },
  fries:        { photo: UNSPLASH('1573080496219-bb080dd4f877'), emoji: '🍟' },
  friedChicken: { photo: UNSPLASH('1626082927389-6cd097cdc6ec'), emoji: '🍗' },
  wings:        { photo: null, emoji: '🍗' },
  nuggets:      { photo: null, emoji: '🍗' },
  garlicBread:  { photo: null, emoji: '🥖' },
  wrap:         { photo: null, emoji: '🌯' },
  sandwich:     { photo: UNSPLASH('1528735602780-2552fd46c7af'), emoji: '🥪' },
  biryani:      { photo: UNSPLASH('1563379091339-03b21ab4a4f8'), emoji: '🍛' },
  curry:        { photo: UNSPLASH('1585937421612-70a008356fbe'), emoji: '🍲' },
  bbq:          { photo: UNSPLASH('1555939594-58d7cb561ad1'), emoji: '🍢' },
  naan:         { photo: null, emoji: '🫓' },
  daal:         { photo: null, emoji: '🥣' },
  salad:        { photo: UNSPLASH('1512621776951-a57141f2eefd'), emoji: '🥗' },
  dessert:      { photo: UNSPLASH('1563805042-7684c019e1cb'), emoji: '🍨' },
  cake:         { photo: UNSPLASH('1578985545062-69928b1d9587'), emoji: '🎂' },
  shake:        { photo: UNSPLASH('1572490122747-3968b75cc699'), emoji: '🥤' },
  softDrink:    { photo: null, emoji: '🥤' },
  coffee:       { photo: UNSPLASH('1509042239860-f550ce710b93'), emoji: '☕' },
  coffee2:      { photo: UNSPLASH('1495474472287-4d71bcdd2085'), emoji: '☕' },
  donut:        { photo: UNSPLASH('1551024601-bec78aea704b'), emoji: '🍩' },
  croissant:    { photo: UNSPLASH('1555507036-ab1f4038808a'), emoji: '🥐' },
  patty:        { photo: null, emoji: '🥟' },
  brownie:      { photo: null, emoji: '🍫' },
  milk:         { photo: null, emoji: '🥛' },
  eggs:         { photo: UNSPLASH('1582722872445-44dc5f7e3c8f'), emoji: '🥚' },
  bread:        { photo: UNSPLASH('1509440159596-0249088772ff'), emoji: '🍞' },
  bananas:      { photo: UNSPLASH('1571771894821-ce9b6c11b08e'), emoji: '🍌' },
  vegetables:   { photo: UNSPLASH('1540420773420-3366772f4999'), emoji: '🥬' },
  tomato:       { photo: null, emoji: '🍅' },
  onion:        { photo: null, emoji: '🧅' },
  chicken:      { photo: null, emoji: '🍗' },
  water:        { photo: null, emoji: '💧' },
  rice:         { photo: null, emoji: '🍚' },
  flour:        { photo: null, emoji: '🌾' },
  sugar:        { photo: null, emoji: '🧂' },
  oil:          { photo: null, emoji: '🫗' },
  tea:          { photo: null, emoji: '🍵' },
  yogurt:       { photo: null, emoji: '🥣' },
  ketchup:      { photo: null, emoji: '🥫' },
  spices:       { photo: null, emoji: '🌶️' },
  detergent:    { photo: null, emoji: '🧺' },
  dishLiquid:   { photo: null, emoji: '🧽' },
  soap:         { photo: null, emoji: '🧼' },
  toothpaste:   { photo: null, emoji: '🪥' },
  tissues:      { photo: null, emoji: '🧻' },
  batteries:    { photo: null, emoji: '🔋' },
  shampoo:      { photo: null, emoji: '🧴' },
  sanitizer:    { photo: null, emoji: '🧴' },
  masks:        { photo: null, emoji: '😷' },
  diapers:      { photo: null, emoji: '👶' },
  bulb:         { photo: null, emoji: '💡' },
  /* store covers */
  supermarket:  { photo: UNSPLASH('1542838132-92c53300491e'), emoji: '🛒' },
  supermarket2: { photo: UNSPLASH('1604719312566-8912e9227c6a'), emoji: '🛒' },
  aisle:        { photo: UNSPLASH('1578916171728-46686eac8d58'), emoji: '🛍️' },
  pharmacy:     { photo: null, emoji: '💊' },
  bakery:       { photo: UNSPLASH('1517433670267-08bbd4be890f'), emoji: '🥐' },
};

export const CATEGORIES = [
  { value: 'food',       label: 'Food',                emoji: '🍔', blurb: 'Meals from restaurants and bakeries' },
  { value: 'groceries',  label: 'Groceries',           emoji: '🥦', blurb: 'Fresh produce, dairy and pantry' },
  { value: 'essentials', label: 'Everyday Essentials', emoji: '🧴', blurb: 'Home care, personal care and more' },
];

/* Stores and products now come from the server (GET /api/catalog) when the app starts.
   VENDORS = [{ id, name, type, kind, tags, rating, ratings, eta, deliveryFee, freeDeliveryOver, minOrder, area, address,
                color, cover, logo, featured, isDemo, isOpen, openText, hours, location }]
   PRODUCTS = [{ id, vendorId, section, name, category, price, image, description, featured, isNew, available, optionGroups }]
   An image, cover or logo is either a key of IMAGES above or "img:<id>" for an uploaded photo. */
export const SUPPORT_TYPES = ['Order or checkout question', 'Missing or incorrect item', 'Delivery/pickup question', 'Payment question', 'Other'];

export const AREAS = ['Defence Road', 'Raiwind Road', 'Sukh Chayn Gardens', 'Valencia Town', 'Lake City', 'DHA Rahbar', 'Bahria Town',
  'Izmir Town', 'EME Society', 'Thokar Niaz Baig', 'Wapda Town', 'Johar Town', 'Faisal Town', 'Model Town', 'Township', 'Iqbal Town',
  'Garden Town', 'Gulberg', 'Shadman', 'Samanabad', 'Mall Road', 'Walled City', 'Shahdara', 'Cantt', 'DHA'];

/* Rough centre of each area [lat, lng], used to start the map in the right place. */
export const AREA_COORDS = {
  'Defence Road': [31.4040, 74.2160], 'Raiwind Road': [31.4180, 74.2280], 'Sukh Chayn Gardens': [31.4250, 74.2300],
  'Valencia Town': [31.4290, 74.2450], 'Lake City': [31.3920, 74.2550], 'DHA Rahbar': [31.3950, 74.2450],
  'Bahria Town': [31.3680, 74.1850], 'Izmir Town': [31.4430, 74.2370], 'EME Society': [31.4400, 74.2200],
  'Thokar Niaz Baig': [31.4720, 74.2400], 'Wapda Town': [31.4300, 74.2650], 'Johar Town': [31.4697, 74.2728],
  'Faisal Town': [31.4800, 74.3000], 'Model Town': [31.4835, 74.3255], Township: [31.4480, 74.3080],
  'Iqbal Town': [31.5090, 74.2860], 'Garden Town': [31.5040, 74.3250], Gulberg: [31.5204, 74.3487],
  Shadman: [31.5400, 74.3300], Samanabad: [31.5300, 74.3000], 'Mall Road': [31.5600, 74.3200],
  'Walled City': [31.5800, 74.3100], Shahdara: [31.6100, 74.2900], Cantt: [31.5100, 74.3800], DHA: [31.4730, 74.4040],
};

/* COMSATS University, Defence Road campus: the default map centre. */
export const COMSATS_LAHORE = [31.4007, 74.2105];

/* Lahore on the map: [[south, west], [north, east]]. Maps can't be dragged far outside this. */
export const LAHORE_BOUNDS = [[31.20, 73.95], [31.75, 74.65]];
export const LAHORE_MAX_BOUNDS = [[31.10, 73.85], [31.85, 74.75]];
export const inLahore = (lat, lng) => lat >= 31.20 && lat <= 31.75 && lng >= 73.95 && lng <= 74.65;

/* Order status flow (same as the server) */
export const ORDER_FLOW = {
  delivery: ['placed', 'accepted', 'preparing', 'on_the_way', 'delivered'],
  pickup: ['placed', 'accepted', 'preparing', 'ready', 'collected'],
};
export const STATUS_LABEL = {
  placed: 'Order placed', accepted: 'Accepted', preparing: 'Being prepared', on_the_way: 'On the way',
  delivered: 'Delivered', ready: 'Ready for pickup', collected: 'Collected', cancelled: 'Cancelled', rejected: 'Declined by store',
};
export const STATUS_TEXT = {
  placed: 'Your order has been sent to the store. It will be accepted shortly.',
  accepted: 'The store has accepted your order.',
  preparing: 'Your items are being prepared and packed.',
  on_the_way: 'A rider is bringing your order to you.',
  delivered: 'Delivered. Enjoy!',
  ready: 'Your order is ready to collect from the store.',
  collected: 'Collected. Enjoy!',
  cancelled: 'This order was cancelled.',
  rejected: 'The store could not take this order. You have not been charged.',
};
export const FINAL_STATUSES = ['delivered', 'collected', 'cancelled', 'rejected'];
export const isActive = (o) => !FINAL_STATUSES.includes(o.status);
export const statusClass = (s) => (['delivered', 'collected'].includes(s) ? 'done' : ['cancelled', 'rejected'].includes(s) ? 'stopped' : '');

/* What a store can do next with an order */
export const NEXT_ACTION = {
  placed: [['accepted', 'Accept'], ['rejected', 'Decline']],
  accepted: [['preparing', 'Start preparing']],
  preparing: [['on_the_way', 'Out for delivery'], ['ready', 'Ready for pickup']],
  on_the_way: [['delivered', 'Mark delivered']],
  ready: [['collected', 'Mark collected']],
};

export const FAQ = [
  ['How do I pay?', 'Cash only for now. Pay the rider when your order arrives, or pay at the counter when you collect it.'],
  ['How do promo codes work?', 'Codes change from time to time. Enter one in your basket or at checkout to see what it takes off. Some codes need a minimum subtotal, and the discount is never more than your subtotal.'],
  ['How does the rider find me?', 'At checkout you drop a pin on the map. The rider uses your exact pin, plus your street address and landmark, to find you.'],
  ['Why is there a minimum order?', 'Each place sets a minimum for delivery. If your items from one place are below it, add a little more or switch to Pickup, which has no minimum.'],
  ['Can I order from more than one place?', 'Yes. Your basket groups items by place. Each place prepares and sends its part separately, so you get one order number per place.'],
  ['Can I cancel an order?', 'Yes, until the store accepts it. Open the order and choose Cancel order. After that, message support and we will help.'],
  ['How does live tracking work?', 'When your order is out for delivery, the rider shares their phone location and you see them move on the map on your tracking page.'],
  ['What are “Demo listing” stores?', 'They are sample stores with made-up names. We use them for testing.'],
];
