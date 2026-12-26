// Database scenario test: runs all migrations in PGlite (Postgres in WASM) with
// stubs for Supabase auth, then walks through a full bar + butchery day.
// Run: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";

const dir = new URL("../migrations", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const db = new PGlite();
const stub = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon;
grant usage on schema public to authenticated, anon;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;
await db.exec(stub);
for (const f of ["0001_schema.sql", "0002_functions.sql", "0003_security.sql"]) {
  let sql = fs.readFileSync(`${dir}/${f}`, "utf8").replace('create extension if not exists "pgcrypto";', "");
  try { await db.exec(sql); console.log("OK", f); } catch (e) { console.error("FAIL", f, e.message); process.exit(1); }
}
await db.exec(fs.readFileSync(`${dir}/../seed.sql`, "utf8"));

const OWNER = "00000000-0000-0000-0000-000000000001";
const BUTCHER = "00000000-0000-0000-0000-000000000002";
const BAR = "00000000-0000-0000-0000-000000000003";
await db.exec(`
insert into auth.users values ('${OWNER}','o@x'),('${BUTCHER}','b@x'),('${BAR}','c@x');
insert into profiles (id, full_name, username, role, department_id) values
 ('${OWNER}','Owner','owner','owner',null),('${BUTCHER}','Butcher','butcher','employee',2),('${BAR}','Barman','barman','employee',1);
`);

let failures = 0;
async function as(uid, sql, params = []) {
  await db.exec(`reset role; select set_config('request.uid', '${uid}', false); set role authenticated;`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role"); }
}
async function expectOk(label, uid, sql, params) {
  try { const r = await as(uid, sql, params); console.log("  ✓", label); return r; }
  catch (e) { failures++; console.log("  ✗", label, "->", e.message); }
}
async function expectFail(label, uid, sql, params, match) {
  try { await as(uid, sql, params); failures++; console.log("  ✗", label, "-> expected an error"); }
  catch (e) {
    if (match && !e.message.includes(match)) { failures++; console.log("  ✗", label, "-> wrong error:", e.message); }
    else console.log("  ✓", label, `(${e.message})`);
  }
}
const eq = (label, a, b) => { const ok = Math.abs(Number(a) - Number(b)) < 0.005; if (!ok) failures++; console.log(ok ? "  ✓" : "  ✗", label, ok ? "" : `-> got ${a}, expected ${b}`); };
const pid = async (name) => (await db.query("select id from products where name=$1", [name])).rows[0].id;

const beef = await pid("Beef"), goat = await pid("Goat meat"), primus = await pid("Primus 72cl"), fanta = await pid("Fanta 30cl");

console.log("\nPurchases & permissions");
await expectOk("owner records beef purchase 25kg @3500", OWNER, "select record_purchase($1, 25, 3500)", [beef]);
await expectOk("owner records goat purchase 10kg @4000", OWNER, "select record_purchase($1, 10, 4000)", [goat]);
await expectOk("owner records primus 48 @900", OWNER, "select record_purchase($1, 48, 900)", [primus]);
await expectOk("owner records fanta 24 @600", OWNER, "select record_purchase($1, 24, 600)", [fanta]);
await expectFail("employee cannot record purchase", BUTCHER, "select record_purchase($1, 5, 1)", [beef], "Only the owner");
await expectFail("bar quantities must be whole", OWNER, "select record_purchase($1, 1.5, 900)", [primus], "whole numbers");
const rows = await as(BAR, "update products set selling_price = 1 where id = $1 returning id", [primus]).catch(() => []);
eq("employee price update affected 0 rows", rows.length, 0);
await expectFail("owner cannot set stock directly (column privilege)", OWNER, "update products set stock_qty = 999 where id = $1", [beef], "permission denied");

console.log("\nButchery session (spec example)");
await expectFail("cannot assign more than available", OWNER, `select open_session($1, $2::jsonb)`, [BUTCHER, JSON.stringify([{ product_id: beef, quantity: 30 }])], "Not enough");
const [{ open_session: bs }] = await expectOk("owner opens butchery session beef 20kg, goat 10kg", OWNER, `select open_session($1, $2::jsonb)`, [BUTCHER, JSON.stringify([{ product_id: beef, quantity: 20 }, { product_id: goat, quantity: 10 }])]);
eq("beef store stock now 5", (await db.query("select stock_qty from products where id=$1", [beef])).rows[0].stock_qty, 5);
await expectFail("second open session for same employee blocked", OWNER, `select open_session($1, $2::jsonb)`, [BUTCHER, JSON.stringify([{ product_id: beef, quantity: 1 }])], "already has a session");
await expectFail("barman cannot see butcher session", BAR, "select confirm_receipt($1)", [bs], "own session");
const vis = await as(BAR, "select count(*)::int n from daily_sessions where id=$1", [bs]);
eq("RLS hides butcher session from barman", vis[0].n, 0);
await expectOk("butcher confirms receipt", BUTCHER, "select confirm_receipt($1)", [bs]);
await expectOk("butcher reports 0.5kg beef waste", BUTCHER, "select report_adjustment($1,$2,'waste',0.5,'trimming fat')", [bs, beef]);
const [{ id: adj }] = await db.query("select id from stock_adjustments where session_id=$1", [bs]).then((r) => r.rows);
await expectFail("butcher cannot approve own adjustment", BUTCHER, "select review_adjustment($1,true)", [adj], "Only the owner");
await expectOk("owner approves waste", OWNER, "select review_adjustment($1,true)", [adj]);
await expectOk("butcher submits closing (beef sold 14.5 remaining 5; goat sold 7 remaining 3)", BUTCHER,
  "select submit_closing($1,$2::jsonb)", [bs, JSON.stringify([
    { product_id: beef, remaining_qty: 5, declared_sold_qty: 14.5 },
    { product_id: goat, remaining_qty: 3, declared_sold_qty: 7 }])]);
let s = (await db.query("select * from daily_sessions where id=$1", [bs])).rows[0];
eq("revenue 114,500", s.revenue, 114500);
eq("COGS 78,750", s.cogs, 78750);
eq("no discrepancies", (await db.query("select count(*)::int n from stock_discrepancies where session_id=$1 and status='open'", [bs])).rows[0].n, 0);
await expectFail("cannot close before payment", OWNER, "select close_session($1)", [bs], "No payment");
await expectOk("butcher submits payment: cash 110,000 + 1 expense 5,000 (pending)", BUTCHER,
  "select submit_payment($1, 110000, 0,0,0,0,0, null, '[]'::jsonb, $2::jsonb)", [bs, JSON.stringify([{ category: "transport", description: "moto", amount: 5000 }])]);
s = (await db.query("select * from daily_sessions where id=$1", [bs])).rows[0];
eq("expected cash before expense approval 114,500", s.expected_cash, 114500);
const [{ id: exp }] = (await db.query("select id from expenses where session_id=$1", [bs])).rows;
await expectOk("owner approves expense", OWNER, "select review_expense($1,true)", [exp]);
s = (await db.query("select * from daily_sessions where id=$1", [bs])).rows[0];
eq("expected cash after expense 109,500", s.expected_cash, 109500);
const [{ id: pay }] = (await db.query("select id from payments where session_id=$1", [bs])).rows;
await expectOk("owner confirms 109,500 received", OWNER, "select confirm_payment($1, 109500)", [pay]);
s = (await db.query("select payment_status from daily_sessions where id=$1", [bs])).rows[0];
console.log("   payment_status =", s.payment_status); if (s.payment_status !== "confirmed") failures++;
await expectOk("owner closes; 1kg goat spoiled", OWNER, "select close_session($1, $2::jsonb)", [bs, JSON.stringify([{ product_id: goat, spoiled_qty: 1 }])]);
eq("beef store stock 5 + 5 carried = 10", (await db.query("select stock_qty from products where id=$1", [beef])).rows[0].stock_qty, 10);
eq("goat store 0 + 2 carried = 2", (await db.query("select stock_qty from products where id=$1", [goat])).rows[0].stock_qty, 2);
eq("beef avg cost preserved 3500", (await db.query("select avg_cost from products where id=$1", [beef])).rows[0].avg_cost, 3500);
s = (await db.query("select status, payment_status from daily_sessions where id=$1", [bs])).rows[0];
console.log("   status =", s.status, "payment =", s.payment_status); if (s.status !== "closed" || s.payment_status !== "closed") failures++;
await expectFail("closed session cannot be edited directly even by owner via function", OWNER, "select report_adjustment($1,$2,'waste',1,'x')", [bs, beef], "closed");
eq("API user cannot update a closed session (0 rows)", (await as("", "update daily_sessions set revenue=0 where id=$1 returning id", [bs])).length, 0);
try { await db.query("update session_items set sold_qty=0 where session_id=$1", [bs]); failures++; console.log("  ✗ raw update on closed items allowed"); } catch (e) { console.log("  ✓ raw update on closed items blocked (", e.message, ")"); }

console.log("\nBar session with inferred sales, missing stock, MoMo, credit");
const [{ open_session: barS }] = await expectOk("owner opens bar session primus 24 fanta 20", OWNER, `select open_session($1,$2::jsonb, null, 5000)`, [BAR, JSON.stringify([{ product_id: primus, quantity: 24 }, { product_id: fanta, quantity: 20 }])]);
await expectFail("bar decimals rejected on assign", OWNER, `select assign_stock($1,$2::jsonb)`, [barS, JSON.stringify([{ product_id: fanta, quantity: 0.5 }])], "whole");
await expectOk("owner adds 4 fanta during day", OWNER, `select assign_stock($1,$2::jsonb)`, [barS, JSON.stringify([{ product_id: fanta, quantity: 4 }])]);
await expectOk("barman records 2 fanta sales", BAR, "select record_sale($1,$2,2,'cash')", [barS, fanta]);
await expectOk("barman reports 1 broken primus", BAR, "select report_adjustment($1,$2,'breakage',1,'dropped')", [barS, primus]);
await expectOk("barman submits closing: primus 11 left, fanta 16 left", BAR, "select submit_closing($1,$2::jsonb)", [barS, JSON.stringify([
  { product_id: primus, remaining_qty: 11, declared_sold_qty: null }, { product_id: fanta, remaining_qty: 16, declared_sold_qty: null }])]);
let items = (await db.query("select p.name, si.* from session_items si join products p on p.id=si.product_id where session_id=$1 order by p.name", [barS])).rows;
// fanta: given 24, recorded 2, inferred 8 -> discrepancy 6 missing; primus: pending breakage not approved -> inferred 13 sold
const f = items.find((i) => i.name.startsWith("Fanta")), p = items.find((i) => i.name.startsWith("Primus"));
eq("primus sold inferred 13 (breakage pending)", p.sold_qty, 13);
eq("fanta sold = recorded 2", f.sold_qty, 2);
eq("fanta discrepancy 6", f.discrepancy_qty, 6);
const [{ id: adj2 }] = (await db.query("select id from stock_adjustments where session_id=$1", [barS])).rows;
await expectOk("owner approves breakage after submission", OWNER, "select review_adjustment($1,true)", [adj2]);
eq("primus sold now 12", (await db.query("select sold_qty from session_items where session_id=$1 and product_id=$2", [barS, primus])).rows[0].sold_qty, 12);
const [{ id: disc }] = (await db.query("select id from stock_discrepancies where session_id=$1 and status='open'", [barS])).rows;
await expectOk("owner charges missing fanta as sale", OWNER, "select resolve_discrepancy($1,'charged_as_sale','not recorded')", [disc]);
s = (await db.query("select * from daily_sessions where id=$1", [barS])).rows[0];
eq("bar revenue = 12*1500 + 8*1000 = 26,000", s.revenue, 26000);
await expectOk("barman pays: cash 20,000, momo received 6,000, sent 6,000, credit 2,000, float kept 3,000", BAR,
  "select submit_payment($1, 20000, 6000, 6000, 0, 0, 3000, 'TX1', $2::jsonb, '[]'::jsonb)", [barS, JSON.stringify([{ customer_name: "Eric", customer_phone: "", amount: 2000 }])]);
s = (await db.query("select * from daily_sessions where id=$1", [barS])).rows[0];
// due = 26000 + 5000 float - 2000 credit - 3000 kept = 26000; expected cash = 20000, momo 6000
eq("expected cash 20,000", s.expected_cash, 20000);
eq("expected momo 6,000", s.expected_momo, 6000);
const lines = (await db.query("select id, kind from payments where session_id=$1", [barS])).rows;
for (const l of lines) await expectOk(`owner confirms ${l.kind}`, OWNER, "select confirm_payment($1, (select amount from payments where id=$1))", [l.id]);
const [{ id: cr }] = (await db.query("select id from credit_sales where session_id=$1", [barS])).rows;
await expectOk("owner accepts credit", OWNER, "select review_credit_sale($1,true)", [cr]);
await expectOk("owner closes bar session", OWNER, "select close_session($1)", [barS]);
await expectOk("customer repays 1,000", OWNER, "select record_credit_repayment($1, 1000, 'cash')", [cr]);
await expectFail("repayment over balance rejected", OWNER, "select record_credit_repayment($1, 5000, 'cash')", [cr], "exceeds");

console.log("\nCorrections & reports");
const [{ id: fItem }] = (await db.query("select id from session_items where session_id=$1 and product_id=$2", [barS, fanta])).rows;
await expectOk("owner corrects closed fanta item (sold 7, carry 16, spoiled 0) with reason", OWNER, "select correct_closed_item($1, 7, 16, 0, 1000, 600, 'recount')", [fItem]);
const loss = (await db.query("select quantity, status from stock_discrepancies where session_item_id=$1", [fItem])).rows[0];
eq("1 fanta now recorded as loss", loss.quantity, 1); if (loss.status !== "recorded_as_loss") failures++;
const audit = (await db.query("select count(*)::int n from audit_logs where reason='recount'")).rows[0].n;
eq("correction audited with reason (>0 rows)", audit > 0 ? 1 : 0, 1);
const summary = await as(OWNER, "select * from report_daily_summary(kigali_today(), kigali_today())");
console.log("   summary:", summary.map((r) => ({ dept: r.department_id, rev: Number(r.revenue), cogs: Number(r.cogs), losses: Number(r.losses), exp: Number(r.expenses) })));
const butch = summary.find((r) => r.department_id === 2);
eq("butchery losses = 0.5kg beef*3500 + 1kg goat*4000 = 5,750", butch.losses, 5750);
eq("butchery expenses 5,000", butch.expenses, 5000);
const empRep = await as(BAR, "select * from report_daily_summary(kigali_today(), kigali_today())");
eq("employee gets no report rows", empRep.length, 0);
await expectOk("product performance runs", OWNER, "select * from report_product_performance(kigali_today(), kigali_today())");
await expectOk("losses report runs", OWNER, "select * from report_losses(kigali_today(), kigali_today())");
const al = await as(BAR, "select count(*)::int n from audit_logs");
eq("employee cannot read audit log", al[0].n, 0);

console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL CHECKS PASSED");
process.exit(failures ? 1 : 0);
