/**
 * Database smoke test for the Supabase migrations.
 *
 * Runs 0001 -> 0011 + seed.sql against an in-memory PostgreSQL (PGlite), then
 * exercises the money-critical paths: quote_cart(), place_order(), delivery
 * schedule snapshot/guards, colour variant pricing/stock, stock
 * reservation/restore, promo bookkeeping and RLS visibility for `anon`.
 *
 * Usage: npm run test:db
 */
import fs from 'node:fs';
import path from 'node:path';

const SQL_FILES = [
  'supabase/migrations/0001_init_schema.sql',
  'supabase/migrations/0002_functions.sql',
  'supabase/migrations/0003_rls.sql',
  'supabase/migrations/0004_shipping_vehicles.sql',
  'supabase/migrations/0005_delivery_schedule.sql',
  'supabase/migrations/0006_email_auth.sql',
  'supabase/migrations/0007_product_storage.sql',
  'supabase/migrations/0008_product_variants.sql',
  'supabase/migrations/0009_product_merchandising.sql',
  'supabase/migrations/0010_product_variant_details.sql',
  'supabase/migrations/0011_dynamic_categories.sql',
  'supabase/seed.sql',
];

let passed = 0;
const failures = [];

function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    passed += 1;
    console.log(`  ok   ${label}`);
  } else {
    failures.push(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    console.log(`  FAIL ${label} -> expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

async function main() {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const one = async (sql, params) => (await db.query(sql, params)).rows[0];

  // Supabase ships these roles; a bare PostgreSQL needs them before 0003_rls.sql.
  await db.exec('create role anon; create role authenticated;');

  for (const file of SQL_FILES) {
    const sql = fs
      .readFileSync(path.join(process.cwd(), file), 'utf8')
      // PGlite has no pgcrypto build; gen_random_uuid() is core since PostgreSQL 13.
      .replace(/create extension[^;]+;/i, '');
    await db.exec(sql);
    console.log(`applied ${file}`);
  }

  const seedCounts = await one(
    `select (select count(*)::int from products) as products,
            (select count(*)::int from categories) as categories,
            (select count(*)::int from promo_codes) as promos,
            (select count(*)::int from shipping_vehicles) as vehicles,
            (select count(*)::int from delivery_time_slots) as slots`,
  );
  check('seed counts', seedCounts, {
    products: 13,
    categories: 6,
    promos: 3,
    vehicles: 2,
    slots: 4,
  });

  // --- profile -> cart trigger ---------------------------------------------
  const { id: profileId } = await one(
    `insert into profiles (full_name, phone)
     values ('Budi Santoso', '6281234567890') returning id`,
  );
  const carts = (await db.query('select id from carts where profile_id = $1', [profileId])).rows;
  check('profiles_create_cart trigger', carts.length, 1);

  let duplicateCartBlocked = false;
  try {
    await db.query('insert into carts (profile_id) values ($1)', [profileId]);
  } catch {
    duplicateCartBlocked = true;
  }
  check('one cart per profile (carts_profile_id_key)', duplicateCartBlocked, true);

  // --- email login profiles (0006) ----------------------------------------
  const { id: emailProfileId } = await one(
    `insert into profiles (full_name, email)
     values ('Siti Email', 'siti@example.com') returning id`,
  );
  const emailCarts = (
    await db.query('select id from carts where profile_id = $1', [emailProfileId])
  ).rows;
  check('email-only profile allowed + cart trigger', emailCarts.length, 1);
  const emailProfile = await one('select email, phone from profiles where id = $1', [
    emailProfileId,
  ]);
  check(
    'email profile stores email and nullable phone',
    { email: emailProfile.email, phone: emailProfile.phone },
    { email: 'siti@example.com', phone: null },
  );

  let duplicateEmailBlocked = false;
  try {
    await db.query(
      `insert into profiles (full_name, email) values ('Duplikat', 'siti@example.com')`,
    );
  } catch {
    duplicateEmailBlocked = true;
  }
  check('unique email index blocks duplicates', duplicateEmailBlocked, true);

  let missingContactBlocked = false;
  try {
    await db.query(`insert into profiles (full_name) values ('Tanpa Kontak')`);
  } catch {
    missingContactBlocked = true;
  }
  check('profile requires email or phone', missingContactBlocked, true);

  const product = await one(
    `select id, price::int as price, stock, min_order
       from products where slug = 'semen-portland-tiga-roda-50-kg'`,
  );
  const smallVehicle = await one(
    `select id from shipping_vehicles where name_id = 'Mobil Kecil'`,
  );
  const largeVehicle = await one(
    `select id from shipping_vehicles where name_id = 'Mobil Besar'`,
  );

  const quote = (code, vehicleId = smallVehicle.id) =>
    `select * from quote_cart('${profileId}', ${code === null ? 'null' : `'${code}'`}, '${vehicleId}', 5000000)`;

  await db.query('insert into cart_items (cart_id, product_id, quantity) values ($1, $2, 20)', [
    carts[0].id,
    product.id,
  ]);

  const priced = await one(quote('HEMAT10'));
  check(
    'quote_cart HEMAT10 (10% of 1,370,000 capped 150,000 + 50,000 shipping)',
    {
      subtotal: Number(priced.subtotal),
      discount: Number(priced.discount_total),
      shipping: Number(priced.shipping_fee),
      total: Number(priced.total),
      message: priced.promo_message,
      code: priced.promo_code,
    },
    { subtotal: 1370000, discount: 137000, shipping: 50000, total: 1283000, message: 'ok', code: 'HEMAT10' },
  );
  check('quote_cart unknown code', (await one(quote('TIDAKADA'))).promo_message, 'promo_not_found');
  check('quote_cart min transaction', (await one(quote('SEMEN5'))).promo_message, 'promo_min_transaction');
  check('quote_cart without code', (await one(quote(null))).promo_message, 'none');

  const largeQuote = await one(quote('HEMAT10', largeVehicle.id));
  check(
    'quote_cart large vehicle rate',
    {
      shipping: Number(largeQuote.shipping_fee),
      total: Number(largeQuote.total),
      vehicle: largeQuote.shipping_vehicle_name_id,
    },
    { shipping: 150000, total: 1383000, vehicle: 'Mobil Besar' },
  );

  const address = await one(
    `insert into addresses (profile_id, label, recipient_name, phone, province, city, district, postal_code, detail, is_default)
     values ($1, 'Rumah', 'Budi Santoso', '6281234567890', 'DKI Jakarta', 'Jakarta Selatan', 'Cilandak', '12430', 'Jl. Melati No. 10, RT 01 RW 02', true)
     returning id`,
    [profileId],
  );

  const order = await one(
    `select * from place_order($1, $2, $3, $4, $5, $6, (now() at time zone 'Asia/Jakarta')::date + 1, '08:00')`,
    [profileId, address.id, 'HEMAT10', 'Tolong dikirim pagi', smallVehicle.id, 5000000],
  );
  check(
    'place_order totals match quote_cart',
    {
      subtotal: Number(order.subtotal),
      discount: Number(order.discount_total),
      shipping: Number(order.shipping_fee),
      total: Number(order.total),
    },
    { subtotal: 1370000, discount: 137000, shipping: 50000, total: 1283000 },
  );
  check('place_order number format', /^BJ-\d{8}-\d{4}$/.test(order.order_number), true);
  check(
    'place_order snapshots the selected vehicle',
    await one(
      `select shipping_vehicle_id, shipping_vehicle_name_id, shipping_vehicle_name_en
         from orders where id = $1`,
      [order.order_id],
    ),
    {
      shipping_vehicle_id: smallVehicle.id,
      shipping_vehicle_name_id: 'Mobil Kecil',
      shipping_vehicle_name_en: 'Small Car',
    },
  );

  const deliverySnapshot = await one(
    'select delivery_date, delivery_time from orders where id = $1',
    [order.order_id],
  );
  check(
    'place_order snapshots delivery schedule',
    { hasDate: Boolean(deliverySnapshot.delivery_date), time: deliverySnapshot.delivery_time },
    { hasDate: true, time: '08:00' },
  );

  const afterCheckout = await one(
    `select (select stock from products where id = $1) as stock,
            (select sold_count from products where id = $1) as sold_count,
            (select count(*)::int from cart_items where cart_id = $2) as cart_items,
            (select used_count from promo_codes where code = 'HEMAT10') as promo_used,
            (select count(*)::int from order_items where order_id = $3) as items,
            (select count(*)::int from promo_redemptions where order_id = $3) as redemptions`,
    [product.id, carts[0].id, order.order_id],
  );
  check('checkout reserves stock, bumps sold_count, clears cart', afterCheckout, {
    stock: 460,
    sold_count: 148,
    cart_items: 0,
    promo_used: 1,
    items: 1,
    redemptions: 1,
  });

  const emptyQuote = await one(quote('HEMAT10'));
  check(
    'quote_cart on empty cart',
    {
      subtotal: Number(emptyQuote.subtotal),
      total: Number(emptyQuote.total),
      message: emptyQuote.promo_message,
    },
    { subtotal: 0, total: 0, message: 'none' },
  );

  // --- cancel restores stock exactly once -----------------------------------
  await db.query(`update orders set status = 'cancelled' where id = $1`, [order.order_id]);
  const afterCancel = await one('select stock, sold_count from products where id = $1', [product.id]);
  check('cancel restores stock + sold_count', afterCancel, { stock: 480, sold_count: 128 });
  check(
    'cancel stamps cancelled_at',
    Boolean((await one('select cancelled_at from orders where id = $1', [order.order_id])).cancelled_at),
    true,
  );

  await db.query(`update orders set status = 'cancelled' where id = $1`, [order.order_id]);
  check(
    'repeat cancel never restores twice',
    await one('select stock, sold_count from products where id = $1', [product.id]),
    { stock: 480, sold_count: 128 },
  );

  // --- single default address -----------------------------------------------
  await db.query(
    `insert into addresses (profile_id, label, recipient_name, phone, province, city, district, postal_code, detail, is_default)
     values ($1, 'Kantor', 'Budi Santoso', '6281234567890', 'DKI Jakarta', 'Jakarta Pusat', 'Menteng', '10310', 'Jl. Sudirman Kav. 5, Lantai 3', true)`,
    [profileId],
  );
  const defaults = (await db.query('select label from addresses where profile_id = $1 and is_default', [profileId]))
    .rows;
  check('addresses_single_default trigger', defaults, [{ label: 'Kantor' }]);

  // --- checkout guards -------------------------------------------------------
  await db.query('insert into cart_items (cart_id, product_id, quantity) values ($1, $2, 5000)', [
    carts[0].id,
    product.id,
  ]);
  check(
    'place_order rejects over-stock carts',
    await db
      .query('select * from place_order($1, $2, null, null, $3, 5000000)', [
        profileId,
        address.id,
        smallVehicle.id,
      ])
      .then(() => 'no error')
      .catch((error) => error.message),
    'insufficient_stock',
  );
  await db.query('delete from cart_items where cart_id = $1', [carts[0].id]);
  check(
    'place_order rejects empty carts',
    await db
      .query('select * from place_order($1, $2, null, null, $3, 5000000)', [
        profileId,
        address.id,
        smallVehicle.id,
      ])
      .then(() => 'no error')
      .catch((error) => error.message),
    'empty_cart',
  );

  // --- delivery schedule guards ---------------------------------------------
  await db.query('insert into cart_items (cart_id, product_id, quantity) values ($1, $2, 20)', [
    carts[0].id,
    product.id,
  ]);
  check(
    'place_order requires a delivery slot',
    await db
      .query('select * from place_order($1, $2, null, null, $3, 5000000)', [
        profileId,
        address.id,
        smallVehicle.id,
      ])
      .then(() => 'no error')
      .catch((error) => error.message),
    'delivery_time_required',
  );
  check(
    'place_order rejects inactive delivery slots',
    await db
      .query(
        `select * from place_order($1, $2, null, null, $3, 5000000, (now() at time zone 'Asia/Jakarta')::date + 1, '23:59')`,
        [profileId, address.id, smallVehicle.id],
      )
      .then(() => 'no error')
      .catch((error) => error.message),
    'delivery_time_unavailable',
  );
  await db.query('update delivery_settings set is_enabled = false where id = true');
  check(
    'place_order rejects disabled delivery',
    await db
      .query(
        `select * from place_order($1, $2, null, null, $3, 5000000, (now() at time zone 'Asia/Jakarta')::date + 1, '08:00')`,
        [profileId, address.id, smallVehicle.id],
      )
      .then(() => 'no error')
      .catch((error) => error.message),
    'delivery_disabled',
  );
  await db.query('update delivery_settings set is_enabled = true where id = true');
  await db.query('delete from cart_items where cart_id = $1', [carts[0].id]);

  // --- expired orders also return their reserved stock ----------------------
  // 80 bags * 68,500 = 5,480,000 -> above freeShippingMin, so shipping must be 0.
  await db.query('insert into cart_items (cart_id, product_id, quantity) values ($1, $2, 80)', [
    carts[0].id,
    product.id,
  ]);
  const secondOrder = await one(
    `select * from place_order($1, $2, null, null, $3, 5000000, (now() at time zone 'Asia/Jakarta')::date + 1, '10:00')`,
    [profileId, address.id, smallVehicle.id],
  );
  check(
    'free shipping above threshold',
    Number((await one('select shipping_fee from orders where id = $1', [secondOrder.order_id])).shipping_fee),
    0,
  );

  await db.query(`update orders set status = 'expired', payment_status = 'expired' where id = $1`, [
    secondOrder.order_id,
  ]);
  check(
    'expired order restores stock',
    await one('select stock from products where id = $1', [product.id]),
    { stock: 480 },
  );

  await db.query(`update orders set status = 'cancelled', payment_status = 'refunded' where id = $1`, [
    secondOrder.order_id,
  ]);
  check(
    'expired -> cancelled does not restore twice',
    await one('select stock from products where id = $1', [product.id]),
    { stock: 480 },
  );

  // --- colour variants (0008): pricing, stock pools, cart uniqueness --------
  const paint = await one(
    `select id, price::int as price, stock
       from products where slug = 'cat-tembok-dulux-pentalite-25-kg'`,
  );
  const redVariant = await one(
    `insert into product_variants (product_id, name_id, name_en, color_hex, sku, price, stock, sort_order)
     values ($1, 'Merah', 'Red', '#DC2626', 'CAT-DLX-PNT25-MRH', 760000, 5, 1)
     returning id`,
    [paint.id],
  );
  const blueVariant = await one(
    `insert into product_variants (product_id, name_id, name_en, sku, stock, sort_order)
     values ($1, 'Biru', 'Blue', 'CAT-DLX-PNT25-BIR', 8, 2)
     returning id`,
    [paint.id],
  );
  await db.query(
    `insert into variant_images (variant_id, url, alt, is_primary)
     values ($1, 'https://example.com/pentalite-merah.jpg', 'Cat Pentalite Merah', true)`,
    [redVariant.id],
  );

  check(
    'variant without price inherits products.price',
    await one(
      `select coalesce(v.price, p.price)::int as price
         from product_variants v join products p on p.id = v.product_id
        where v.id = $1`,
      [blueVariant.id],
    ),
    { price: 745000 },
  );
  check(
    'variant sku is unique',
    await db
      .query(
        `insert into product_variants (product_id, name_id, name_en, sku)
         values ($1, 'Merah Lagi', 'Red Again', 'CAT-DLX-PNT25-MRH')`,
        [paint.id],
      )
      .then(() => 'no error')
      .catch((error) => error.message),
    'duplicate key value violates unique constraint "product_variants_sku_key"',
  );
  check(
    'variant colour name is unique per product',
    await db
      .query(
        `insert into product_variants (product_id, name_id, name_en, sku)
         values ($1, 'merah', 'Lowercase Red', 'CAT-DLX-PNT25-MRH2')`,
        [paint.id],
      )
      .then(() => 'no error')
      .catch((error) => error.message),
    'duplicate key value violates unique constraint "product_variants_product_name_key"',
  );
  check(
    'variant_images allows a single primary per variant',
    await db
      .query(
        `insert into variant_images (variant_id, url, is_primary) values ($1, 'https://example.com/second.jpg', true)`,
        [redVariant.id],
      )
      .then(() => 'no error')
      .catch((error) => error.message),
    'duplicate key value violates unique constraint "variant_images_one_primary_idx"',
  );

  const { id: variantProfileId } = await one(
    `insert into profiles (full_name, phone) values ('Varian Tester', '6289988776655') returning id`,
  );
  const variantCart = await one('select id from carts where profile_id = $1', [variantProfileId]);
  const variantQuote = (code = null) =>
    one(
      `select * from quote_cart($1, $2, $3, 5000000)`,
      [variantProfileId, code, smallVehicle.id],
    );

  await db.query('insert into cart_items (cart_id, product_id, quantity) values ($1, $2, 1)', [
    variantCart.id,
    paint.id,
  ]);
  check(
    'one variant-less cart line per product',
    await db
      .query('insert into cart_items (cart_id, product_id, quantity) values ($1, $2, 1)', [
        variantCart.id,
        paint.id,
      ])
      .then(() => 'no error')
      .catch((error) => error.message),
    'duplicate key value violates unique constraint "cart_items_cart_product_null_variant_idx"',
  );
  await db.query('delete from cart_items where cart_id = $1', [variantCart.id]);

  await db.query(
    'insert into cart_items (cart_id, product_id, variant_id, quantity) values ($1, $2, $3, 2)',
    [variantCart.id, paint.id, redVariant.id],
  );
  await db.query(
    'insert into cart_items (cart_id, product_id, variant_id, quantity) values ($1, $2, $3, 3)',
    [variantCart.id, paint.id, blueVariant.id],
  );
  check(
    'same product can sit in the cart once per colour',
    (await one('select count(*)::int as n from cart_items where cart_id = $1', [variantCart.id])).n,
    2,
  );
  check(
    'one cart line per variant',
    await db
      .query(
        'insert into cart_items (cart_id, product_id, variant_id, quantity) values ($1, $2, $3, 1)',
        [variantCart.id, paint.id, redVariant.id],
      )
      .then(() => 'no error')
      .catch((error) => error.message),
    'duplicate key value violates unique constraint "cart_items_cart_variant_idx"',
  );
  check(
    'composite FK rejects a variant from another product',
    await db
      .query(
        'insert into cart_items (cart_id, product_id, variant_id, quantity) values ($1, $2, $3, 1)',
        [carts[0].id, product.id, redVariant.id],
      )
      .then(() => 'no error')
      .catch((error) => error.code),
    '23503',
  );

  const variantPriced = await variantQuote('HEMAT10');
  check(
    'quote_cart prices each variant (2 x 760,000 + 3 x 745,000, 10% capped 150,000)',
    {
      subtotal: Number(variantPriced.subtotal),
      discount: Number(variantPriced.discount_total),
      shipping: Number(variantPriced.shipping_fee),
      total: Number(variantPriced.total),
      message: variantPriced.promo_message,
      code: variantPriced.promo_code,
    },
    {
      subtotal: 3755000,
      discount: 150000,
      shipping: 50000,
      total: 3655000,
      message: 'ok',
      code: 'HEMAT10',
    },
  );

  const variantAddress = await one(
    `insert into addresses (profile_id, label, recipient_name, phone, province, city, district, postal_code, detail, is_default)
     values ($1, 'Rumah', 'Varian Tester', '6289988776655', 'DKI Jakarta', 'Jakarta Selatan', 'Cilandak', '12430', 'Jl. Kenanga No. 3', true)
     returning id`,
    [variantProfileId],
  );
  const placeVariantOrder = () =>
    db.query(
      `select * from place_order($1, $2, $3, null, $4, 5000000, (now() at time zone 'Asia/Jakarta')::date + 1, '08:00')`,
      [variantProfileId, variantAddress.id, 'HEMAT10', smallVehicle.id],
    );

  await db.query(
    'update cart_items set quantity = 6 where cart_id = $1 and variant_id = $2',
    [variantCart.id, redVariant.id],
  );
  check(
    'place_order rejects over-stock variant carts',
    await placeVariantOrder()
      .then(() => 'no error')
      .catch((error) => error.message),
    'insufficient_stock',
  );
  await db.query(
    'update cart_items set quantity = 2 where cart_id = $1 and variant_id = $2',
    [variantCart.id, redVariant.id],
  );

  await db.query('update product_variants set is_active = false where id = $1', [blueVariant.id]);
  check(
    'place_order rejects inactive variants',
    await placeVariantOrder()
      .then(() => 'no error')
      .catch((error) => error.message),
    'product_unavailable',
  );
  await db.query('update product_variants set is_active = true where id = $1', [blueVariant.id]);

  const variantOrder = (await placeVariantOrder()).rows[0];
  check(
    'place_order totals match the variant quote',
    {
      subtotal: Number(variantOrder.subtotal),
      discount: Number(variantOrder.discount_total),
      shipping: Number(variantOrder.shipping_fee),
      total: Number(variantOrder.total),
    },
    { subtotal: 3755000, discount: 150000, shipping: 50000, total: 3655000 },
  );
  check(
    'place_order snapshots variant name, sku, price and image',
    (
      await db.query(
        `select variant_name, variant_sku, unit_price::int as unit_price, quantity,
                subtotal::int as subtotal, image_url
           from order_items
          where order_id = $1
          order by variant_name`,
        [variantOrder.order_id],
      )
    ).rows,
    [
      {
        variant_name: 'Biru',
        variant_sku: 'CAT-DLX-PNT25-BIR',
        unit_price: 745000,
        quantity: 3,
        subtotal: 2235000,
        image_url: null,
      },
      {
        variant_name: 'Merah',
        variant_sku: 'CAT-DLX-PNT25-MRH',
        unit_price: 760000,
        quantity: 2,
        subtotal: 1520000,
        image_url: 'https://example.com/pentalite-merah.jpg',
      },
    ],
  );

  const afterVariantCheckout = await one(
    `select (select stock from products where id = $1) as product_stock,
            (select sold_count from products where id = $1) as sold_count,
            (select stock from product_variants where id = $2) as red_stock,
            (select stock from product_variants where id = $3) as blue_stock,
            (select count(*)::int from cart_items where cart_id = $4) as cart_items`,
    [paint.id, redVariant.id, blueVariant.id, variantCart.id],
  );
  check('checkout decrements both stock pools and clears the cart', afterVariantCheckout, {
    product_stock: 85,
    sold_count: 63,
    red_stock: 3,
    blue_stock: 5,
    cart_items: 0,
  });

  await db.query(`update orders set status = 'cancelled' where id = $1`, [variantOrder.order_id]);
  const afterVariantCancel = await one(
    `select (select stock from products where id = $1) as product_stock,
            (select sold_count from products where id = $1) as sold_count,
            (select stock from product_variants where id = $2) as red_stock,
            (select stock from product_variants where id = $3) as blue_stock`,
    [paint.id, redVariant.id, blueVariant.id],
  );
  check('cancel restores both stock pools', afterVariantCancel, {
    product_stock: 90,
    sold_count: 58,
    red_stock: 5,
    blue_stock: 8,
  });

  // An inactive variant must stay hidden from the storefront (RLS below).
  const archivedVariant = await one(
    `insert into product_variants (product_id, name_id, name_en, sku, stock, is_active)
     values ($1, 'Arsip', 'Archived', 'CAT-DLX-PNT25-ARS', 0, false)
     returning id`,
    [paint.id],
  );
  await db.query(
    `insert into variant_images (variant_id, url) values ($1, 'https://example.com/pentalite-arsip.jpg')`,
    [archivedVariant.id],
  );

  // --- merchandising columns (0009): defaults + owner-only fields ------------
  const merchandisingDefault = await one(
    `select low_stock_threshold, is_visible, cost_price, material_type
       from products where id = $1`,
    [paint.id],
  );
  check('0009 product merchandising defaults', merchandisingDefault, {
    low_stock_threshold: 10,
    is_visible: true,
    cost_price: null,
    material_type: null,
  });
  await db.query(
    `update products
        set cost_price = 50000, price_unit = 'sak', stock_unit = 'sak',
            low_stock_threshold = 5, material_type = 'Cat', is_visible = false
      where id = $1`,
    [paint.id],
  );
  const merchandisingSaved = await one(
    `select cost_price::int as cost_price, price_unit, stock_unit, low_stock_threshold,
            material_type, is_visible
       from products where id = $1`,
    [paint.id],
  );
  check('0009 product merchandising columns persist', merchandisingSaved, {
    cost_price: 50000,
    price_unit: 'sak',
    stock_unit: 'sak',
    low_stock_threshold: 5,
    material_type: 'Cat',
    is_visible: false,
  });

  // --- variant details (0010): description, compare price, min order --------
  const variantDetailColumns = await one(
    `select count(*)::int as n
       from information_schema.columns
      where table_name = 'product_variants'
        and column_name in ('description', 'compare_price', 'min_order')`,
  );
  check('0010 variant detail columns exist', variantDetailColumns.n, 3);

  const variantDetailDefaults = await one(
    `select description, compare_price, min_order from product_variants where id = $1`,
    [archivedVariant.id],
  );
  check('0010 variant detail defaults', variantDetailDefaults, {
    description: null,
    compare_price: null,
    min_order: 1,
  });

  await db.query(
    `update product_variants
        set description = 'Motif batu alam', compare_price = 800000, min_order = 3
      where id = $1`,
    [archivedVariant.id],
  );
  const variantDetailSaved = await one(
    `select description, compare_price::int as compare_price, min_order
       from product_variants where id = $1`,
    [archivedVariant.id],
  );
  check('0010 variant detail columns persist', variantDetailSaved, {
    description: 'Motif batu alam',
    compare_price: 800000,
    min_order: 3,
  });

  const placeOrderMinOrder = await one(
    `select pg_get_functiondef(
              'public.place_order(uuid,uuid,text,text,uuid,numeric,date,text)'::regprocedure
            ) like '%coalesce(v.min_order, p.min_order)%' as uses_variant_min_order`,
  );
  check('0010 place_order honours the variant minimum order', placeOrderMinOrder.uses_variant_min_order, true);

  // --- 0011 dynamic categories: case-insensitive unique names ---------------
  const categoryInsert = await one(
    `insert into categories (slug, name_id, name_en)
     values ('uji-kategori', 'Pipa & Plumbing', 'Pipa & Plumbing')
     returning id`,
  );
  check('0011 category can be created', Boolean(categoryInsert.id), true);

  let duplicateCategoryBlocked = false;
  try {
    await db.query(
      `insert into categories (slug, name_id, name_en)
       values ('uji-kategori-duplikat', '  pipa & plumbing ', 'Pipa 2')`,
    );
  } catch {
    duplicateCategoryBlocked = true;
  }
  check(
    '0011 category duplicate name rejected (case/space insensitive)',
    duplicateCategoryBlocked,
    true,
  );

  const categoryTotal = await one('select count(*)::int as n from categories');
  check('0011 category count unchanged after duplicate attempt', categoryTotal.n, 7);

  // --- RLS: anon reads the active catalog only ------------------------------
  await db.exec(`
    grant usage on schema public to anon;
    grant select on all tables in schema public to anon;
    set role anon;
  `);
  check('anon sees the catalog', (await one('select count(*)::int as n from products')).n, 13);
  check('anon sees active promos', (await one('select count(*)::int as n from promo_codes')).n, 3);
  check('anon sees active vehicles', (await one('select count(*)::int as n from shipping_vehicles')).n, 2);
  check('anon cannot read delivery settings', (await one('select count(*)::int as n from delivery_settings')).n, 0);
  check('anon cannot read delivery slots', (await one('select count(*)::int as n from delivery_time_slots')).n, 0);
  check('anon sees no orders', (await one('select count(*)::int as n from orders')).n, 0);
  check('anon sees no profiles', (await one('select count(*)::int as n from profiles')).n, 0);
  check('anon sees no sessions', (await one('select count(*)::int as n from auth_sessions')).n, 0);
  check('anon sees active variants only', (await one('select count(*)::int as n from product_variants')).n, 2);
  check('anon sees images of active variants only', (await one('select count(*)::int as n from variant_images')).n, 1);
  await db.exec('reset role');

  await db.close();

  console.log(`\n${passed} checks passed, ${failures.length} failed`);
  if (failures.length > 0) {
    for (const failure of failures) console.error(` - ${failure}`);
    process.exit(1);
  }
  console.log('DB_SMOKE_OK');
}

main().catch((error) => {
  console.error('DB_SMOKE_FAIL', error.message);
  process.exit(1);
});
