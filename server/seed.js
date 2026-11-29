import { all, get, run, tx } from './db.js';
import { hashPassword } from './auth.js';

const now = () => new Date().toISOString();

function escapeXml(value) {
  return String(value).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);
}

function initials(name) {
  return name
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');
}

/**
 * Original artwork placeholder: gradient tile with the item initials.
 * Stored as a data URI so the seeded menu works without any external image host.
 */
function tile(label, tag, from, to) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">
<defs>
  <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/>
  </linearGradient>
</defs>
<rect width="640" height="480" fill="url(#g)"/>
<circle cx="548" cy="76" r="150" fill="#ffffff" opacity="0.10"/>
<circle cx="76" cy="424" r="128" fill="#ffffff" opacity="0.08"/>
<circle cx="320" cy="216" r="96" fill="#ffffff" opacity="0.14"/>
<text x="320" y="248" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-size="78" fill="#ffffff" opacity="0.96">${escapeXml(label)}</text>
<text x="320" y="322" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="24" letter-spacing="7" fill="#ffffff" opacity="0.78">${escapeXml(tag)}</text>
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

const CATEGORIES = [
  { name: 'Burgers', icon: 'burger', sort_order: 1 },
  { name: 'Pizza', icon: 'pizza', sort_order: 2 },
  { name: 'Wraps', icon: 'wrap', sort_order: 3 },
  { name: 'Desserts', icon: 'dessert', sort_order: 4 },
  { name: 'Drinks', icon: 'drink', sort_order: 5 },
];

const RESTAURANTS = [
  {
    name: 'Smash Burger Co.',
    cuisine: 'Burgers',
    description: 'Hand-pressed beef patties, toasted brioche buns and our own house sauces.',
    address: 'Al Khuwair, Muscat',
    latitude: 23.588,
    longitude: 58.3829,
    is_open: 1,
    sort_order: 1,
    colors: ['#7A2E1D', '#C2552F'],
  },
  {
    name: 'Napoli Slice',
    cuisine: 'Pizza',
    description: 'Stone-baked pizza with a slow-fermented dough and San Marzano tomatoes.',
    address: 'Al Mouj, Muscat',
    latitude: 23.6221,
    longitude: 58.2731,
    is_open: 1,
    sort_order: 2,
    colors: ['#1F5C4A', '#2E8B6B'],
  },
  {
    name: 'Shawarma Yard',
    cuisine: 'Arabic',
    description: 'Charcoal-grilled shawarma and mixed grills, wrapped fresh to order.',
    address: 'Ruwi High Street, Muscat',
    latitude: 23.5917,
    longitude: 58.5417,
    is_open: 1,
    sort_order: 3,
    colors: ['#2C3A63', '#4A5E96'],
  },
];

const FOOD = [
  // Smash Burger Co.
  { r: 0, c: 'Burgers', name: 'Classic Smash Burger', description: 'Beef patty, cheddar, pickles, onion and house sauce.', price: 1500, featured: 1, colors: ['#7A2E1D', '#C2552F'] },
  { r: 0, c: 'Burgers', name: 'Double Cheese Burger', description: 'Two smashed patties with double cheddar and caramelised onion.', price: 2200, old_price: 2600, colors: ['#6E2A18', '#B44A2A'] },
  { r: 0, c: 'Burgers', name: 'Crispy Chicken Burger', description: 'Buttermilk-fried chicken, slaw and chipotle mayo.', price: 1700, colors: ['#8A4B12', '#D08030'] },
  { r: 0, c: 'Burgers', name: 'Spicy Jalapeño Burger', description: 'Beef patty, jalapeños, pepper jack and smoky sauce.', price: 1900, featured: 1, colors: ['#5C2317', '#A33A2A'] },
  { r: 0, c: 'Burgers', name: 'Loaded Fries', description: 'Fries topped with cheese sauce, beef crumbs and spring onion.', price: 1000, colors: ['#8A6A18', '#C9A227'] },
  // Napoli Slice
  { r: 1, c: 'Pizza', name: 'Margherita Pizza', description: 'San Marzano tomato, fior di latte and fresh basil.', price: 2200, colors: ['#1F5C4A', '#2E8B6B'] },
  { r: 1, c: 'Pizza', name: 'Pepperoni Pizza', description: 'Spiced beef pepperoni with mozzarella and oregano.', price: 2900, featured: 1, colors: ['#8C2A2A', '#C4492F'] },
  { r: 1, c: 'Pizza', name: 'BBQ Chicken Pizza', description: 'Grilled chicken, barbecue sauce, red onion and mozzarella.', price: 3100, old_price: 3600, colors: ['#4B3A1C', '#96702B'] },
  { r: 1, c: 'Pizza', name: 'Four Cheese Pizza', description: 'Mozzarella, cheddar, parmesan and blue cheese blend.', price: 3300, colors: ['#6A5A1F', '#B39A3C'] },
  { r: 1, c: 'Desserts', name: 'Chocolate Lava Cake', description: 'Warm dark chocolate cake with a molten centre.', price: 1200, colors: ['#3B2418', '#6E4326'] },
  // Shawarma Yard
  { r: 2, c: 'Wraps', name: 'Chicken Shawarma Wrap', description: 'Marinated chicken, garlic sauce, pickles and fries in a saj wrap.', price: 900, colors: ['#2C3A63', '#4A5E96'] },
  { r: 2, c: 'Wraps', name: 'Beef Shawarma Wrap', description: 'Slow-roasted beef, tahini, tomato and parsley.', price: 1100, colors: ['#4A2C2C', '#7C4646'] },
  { r: 2, c: 'Wraps', name: 'Mixed Grill Platter', description: 'Chicken tikka, kofta and lamb chops with rice and grilled veg.', price: 4500, featured: 1, colors: ['#5B2A1A', '#9C4A28'] },
  { r: 2, c: 'Desserts', name: 'Kunafa with Honey', description: 'Crisp kunafa with cream, pistachio and honey syrup.', price: 1400, old_price: 1700, colors: ['#7A4A12', '#C08A2E'] },
  { r: 2, c: 'Drinks', name: 'Fresh Lemon Mint', description: 'Blended lemon and mint, served ice cold.', price: 500, colors: ['#2F5E2A', '#5D9E48'] },
  { r: 2, c: 'Drinks', name: 'Karak Tea', description: 'Strong milk tea with cardamom and saffron.', price: 300, colors: ['#5A3B1E', '#96703C'] },
];

export function seedDatabase({ force = false } = {}) {
  const existingRestaurants = get('SELECT COUNT(*) AS count FROM restaurants');
  const existingAdmin = get('SELECT COUNT(*) AS count FROM admins');

  tx(() => {
    if (!existingAdmin?.count) {
      run(
        `INSERT INTO admins (username, password_hash, display_name, created_at) VALUES (?, ?, ?, ?)`,
        [process.env.ADMIN_USERNAME || 'admin', hashPassword(process.env.ADMIN_PASSWORD || 'MyFood@2026'), 'Store Owner', now()],
      );
    }

    // Single admin/rider mode: the owner is the only rider. The riders table
    // and orders.rider_id already exist so multiple riders can be enabled later.
    const riderCount = get('SELECT COUNT(*) AS count FROM riders');
    if (!riderCount?.count) {
      const owner = get('SELECT id FROM admins ORDER BY id LIMIT 1');
      run('INSERT INTO riders (admin_id, name, phone, is_active, created_at) VALUES (?, ?, ?, 1, ?)', [
        owner?.id ?? null,
        'Store Owner',
        '',
        now(),
      ]);
    }

    const settings = get('SELECT id FROM business_settings WHERE id = 1');
    if (!settings) {
      run(
        `INSERT INTO business_settings
          (id, business_name, tagline, logo_url, phone, whatsapp, currency, delivery_fee_baisa, min_order_baisa, is_open, primary_color, accent_color, address, updated_at)
         VALUES (1, ?, ?, ?, ?, ?, 'OMR', ?, ?, 1, ?, ?, ?, ?)`,
        [
          'MY FOOD',
          'Fresh food, delivered across Muscat',
          '/brand/logo.svg',
          '+968 9000 0000',
          '96890000000',
          500,
          1000,
          '#0E5C4A',
          '#E8A33D',
          'Al Khuwair, Muscat, Oman',
          now(),
        ],
      );
    }

    if (force || !existingRestaurants?.count) {
      if (force) {
        run('DELETE FROM order_events');
        run('DELETE FROM order_items');
        run('DELETE FROM orders');
        run('DELETE FROM delivery_addresses');
        run('DELETE FROM customers');
        run('DELETE FROM food_items');
        run('DELETE FROM restaurants');
        run('DELETE FROM categories');
      }

      const categoryIds = {};
      for (const category of CATEGORIES) {
        const result = run('INSERT INTO categories (name, icon, sort_order, created_at) VALUES (?, ?, ?, ?)', [
          category.name,
          category.icon,
          category.sort_order,
          now(),
        ]);
        categoryIds[category.name] = result.lastInsertRowid;
      }

      const restaurantIds = [];
      for (const restaurant of RESTAURANTS) {
        const result = run(
          `INSERT INTO restaurants (name, description, image_url, cuisine, address, latitude, longitude, is_open, is_active, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
          [
            restaurant.name,
            restaurant.description,
            tile(initials(restaurant.name), restaurant.cuisine.toUpperCase(), restaurant.colors[0], restaurant.colors[1]),
            restaurant.cuisine,
            restaurant.address || '',
            restaurant.latitude ?? null,
            restaurant.longitude ?? null,
            restaurant.is_open,
            restaurant.sort_order,
            now(),
            now(),
          ],
        );
        restaurantIds.push(result.lastInsertRowid);
      }

      FOOD.forEach((item, index) => {
        run(
          `INSERT INTO food_items
            (restaurant_id, category_id, name, description, price_baisa, old_price_baisa, image_url, is_available, is_featured, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
          [
            restaurantIds[item.r],
            categoryIds[item.c],
            item.name,
            item.description,
            item.price,
            item.old_price || null,
            tile(initials(item.name), item.c.toUpperCase(), item.colors[0], item.colors[1]),
            item.featured || 0,
            index,
            now(),
            now(),
          ],
        );
      });
    }
  });

  return {
    restaurants: get('SELECT COUNT(*) AS count FROM restaurants')?.count ?? 0,
    categories: get('SELECT COUNT(*) AS count FROM categories')?.count ?? 0,
    food_items: get('SELECT COUNT(*) AS count FROM food_items')?.count ?? 0,
    admins: get('SELECT COUNT(*) AS count FROM admins')?.count ?? 0,
  };
}

export function seedIfEmpty() {
  return seedDatabase({ force: false });
}

export { all };
