export const TOKEN_STORAGE_KEY = 'twiggy_genie_token';

export const MCP_TOOLS = [
  { name: 'search_restaurants', label: 'Search', desc: 'Discover open kitchens by city, cuisine, or rating' },
  { name: 'get_menu', label: 'Menu', desc: 'Browse dishes filtered by diet, spice, allergens & ETA' },
  { name: 'add_to_cart', label: 'Add Item', desc: 'Add verified dishes using live database pricing' },
  { name: 'view_cart', label: 'View Cart', desc: 'Inspect items, subtotal, fee & grand total' },
  { name: 'preview_order', label: 'Preview', desc: 'Prepare an expiring confirmation preview' },
  { name: 'place_order', label: 'Place Order', desc: 'Gated behind your explicit approval' },
  { name: 'track_order', label: 'Track', desc: 'Check live order status & ETA' },
  { name: 'cancel_order', label: 'Cancel', desc: 'Cancel eligible PLACED or ACCEPTED orders' },
];

export const ORDER_TIMELINE_STEPS = [
  { key: 'PLACED', label: 'Placed' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way' },
  { key: 'DELIVERED', label: 'Delivered' },
];

export const DIET_OPTIONS = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-Veg' },
];

export const ALLERGEN_OPTIONS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
];

export const SUPPORTED_CITIES = [
  'Bengaluru',
  'Chennai',
  'Delhi',
  'Hyderabad',
  'Mumbai',
  'Pune',
];

export const STARTER_PROMPTS = [
  {
    category: 'Discover',
    icon: 'search',
    title: 'Explore open kitchens',
    prompt: 'Find open restaurants in Bengaluru under my budget',
  },
  {
    category: 'Tailored',
    icon: 'leaf',
    title: 'Safe for my diet',
    prompt: 'Recommend mild, highly rated dishes that match my diet and avoid my allergens',
  },
  {
    category: 'Cart',
    icon: 'bag',
    title: 'Check my bag',
    prompt: 'View my current cart',
  },
  {
    category: 'Checkout',
    icon: 'receipt',
    title: 'Review before ordering',
    prompt: 'Preview my order for checkout',
  },
];
