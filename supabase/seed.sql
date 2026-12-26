-- Optional starter products (illustrative prices — edit them in the app).
-- Stock starts at zero: record purchases in Inventory to add stock and cost.
insert into public.products (department_id, name, category, unit, selling_price, low_stock_threshold) values
  (1, 'Primus 72cl',  'Beer',       'bottle', 1500, 24),
  (1, 'Mützig 50cl',  'Beer',       'bottle', 2500, 12),
  (1, 'Amstel 33cl',  'Beer',       'bottle', 2500, 12),
  (1, 'Fanta 30cl',   'Soft drink', 'bottle', 1000, 12),
  (1, 'Water 50cl',   'Water',      'bottle',  500, 12),
  (2, 'Beef',         'Meat',       'kg',     5000, 5),
  (2, 'Goat meat',    'Meat',       'kg',     6000, 3)
on conflict (department_id, name) do nothing;
