/**
 * Database smoke test for the Supabase migrations.
 *
 * Runs 0001 -> 0004 + seed.sql against an in-memory PostgreSQL (PGlite), then
 * exercises the money-critical paths: quote_cart(), place_order(), stock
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
            (select count(*)::int from shipping_vehicles) as vehicles`,
  );
  check('seed counts', seedCounts, { products: 13, categories: 6, promos: 3, vehicles: 2 });

  // --- profile -> cart trigger ---------------------------------------------
  const { id: profileId } = await one(
    `insert into profiles (full_name, phone)
     values ('Budi Santoso', '6281234567890') returning id`,
  );
  const carts = (await db.query('select id from carts where profile_id = $1', [profileId])).rows;
  check('profiles_create_cart trigger', carts.length, 1);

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

  const order = await one('select * from place_order($1, $2, $3, $4, $5, $6)', [
    profileId,
    address.id,
    'HEMAT10',
    'Tolong dikirim pagi',
    smallVehicle.id,
    5000000,
  ]);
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

  // --- expired orders also return their reserved stock ----------------------
  // 80 bags * 68,500 = 5,480,000 -> above freeShippingMin, so shipping must be 0.
  await db.query('insert into cart_items (cart_id, product_id, quantity) values ($1, $2, 80)', [
    carts[0].id,
    product.id,
  ]);
  const secondOrder = await one('select * from place_order($1, $2, null, null, $3, 5000000)', [
    profileId,
    address.id,
    smallVehicle.id,
  ]);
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

  // --- RLS: anon reads the active catalog only ------------------------------
  await db.exec(`
    grant usage on schema public to anon;
    grant select on all tables in schema public to anon;
    set role anon;
  `);
  check('anon sees the catalog', (await one('select count(*)::int as n from products')).n, 13);
  check('anon sees active promos', (await one('select count(*)::int as n from promo_codes')).n, 3);
  check('anon sees active vehicles', (await one('select count(*)::int as n from shipping_vehicles')).n, 2);
  check('anon sees no orders', (await one('select count(*)::int as n from orders')).n, 0);
  check('anon sees no profiles', (await one('select count(*)::int as n from profiles')).n, 0);
  check('anon sees no sessions', (await one('select count(*)::int as n from auth_sessions')).n, 0);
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
