import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, money, num, qty } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProductForm } from "@/components/forms/product-form";
import { ActionButton } from "@/components/forms/simple-action";
import { toggleProduct } from "@/app/actions/owner";
import type { Product } from "@/lib/types";

export const metadata: Metadata = { title: "Products" };

export default async function ProductsPage(props: PageProps<"/products">) {
  const sp = (await props.searchParams) as Record<string, string | undefined>;
  const supabase = await createClient();
  const [{ data: products }, { data: prices }] = await Promise.all([
    supabase.from("products").select("*").order("department_id").order("category").order("name"),
    supabase.from("product_prices").select("product_id, selling_price, avg_cost, effective_from").order("effective_from", { ascending: false }).limit(500),
  ]);
  const list = (products ?? []) as Product[];
  const history = new Map<string, { selling_price: number; avg_cost: number; effective_from: string }[]>();
  for (const p of prices ?? []) {
    const arr = history.get(p.product_id) ?? [];
    if (arr.length < 6) arr.push(p);
    history.set(p.product_id, arr);
  }

  return (
    <>
      <PageHeader
        title="Products"
        description="Names, units and selling prices. Purchase cost is set when you record a purchase (weighted average)."
      />
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Add a product</CardTitle>
          <CardDescription>Different bottle sizes or cuts with different prices should be separate products.</CardDescription>
        </CardHeader>
        <CardContent>
          <ProductForm defaultDept={sp.dept === "butchery" ? 2 : 1} />
        </CardContent>
      </Card>

      {[1, 2].map((dept) => {
        const items = list.filter((p) => p.department_id === dept);
        const weight = dept === 2;
        return (
          <section key={dept} className="mb-8">
            <h2 className={`mb-3 flex items-center gap-2 text-lg font-semibold ${weight ? "text-butchery-700" : "text-bar-700"}`}>
              <span className={`h-5 w-1.5 rounded-full ${weight ? "bg-butchery-600" : "bg-bar-500"}`} />
              {weight ? "Butchery products" : "Bar products"}
            </h2>
            {items.length === 0 ? <EmptyState title="No products yet" /> : null}
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {items.map((p) => {
                const margin = num(p.selling_price) - num(p.avg_cost);
                return (
                  <Card key={p.id} className={p.active ? "" : "opacity-60"}>
                    <CardContent className="pt-4 sm:pt-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold">{p.name}</p>
                          <p className="text-xs text-muted">{p.category} · per {p.unit}</p>
                        </div>
                        {p.active ? null : <Badge variant="neutral">Inactive</Badge>}
                      </div>
                      <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                        <div><dt className="text-xs text-muted">Price</dt><dd className="tabular font-semibold">{money(p.selling_price, false)}</dd></div>
                        <div><dt className="text-xs text-muted">Avg cost</dt><dd className="tabular">{money(p.avg_cost, false)}</dd></div>
                        <div><dt className="text-xs text-muted">Margin</dt><dd className={`tabular font-medium ${margin < 0 ? "text-red-600" : "text-emerald-700"}`}>{money(margin, false)}</dd></div>
                        <div className="col-span-3">
                          <dt className="text-xs text-muted">In store</dt>
                          <dd className={`tabular font-medium ${num(p.stock_qty) <= num(p.low_stock_threshold) ? "text-red-600" : ""}`}>
                            {qty(p.stock_qty, p.unit, weight)} <span className="text-xs font-normal text-muted">(low at {qty(p.low_stock_threshold, null, weight)})</span>
                          </dd>
                        </div>
                      </dl>
                      <details className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                        <summary className="cursor-pointer font-medium text-primary-700">Edit</summary>
                        <div className="mt-3"><ProductForm product={p} /></div>
                        <div className="mt-3 border-t border-border pt-3">
                          <ActionButton action={toggleProduct} fields={{ id: p.id, active: p.active ? "false" : "true" }} variant={p.active ? "outline" : "secondary"}>
                            {p.active ? "Deactivate" : "Activate"}
                          </ActionButton>
                        </div>
                      </details>
                      {history.get(p.id)?.length ? (
                        <details className="mt-2 px-1 text-xs">
                          <summary className="cursor-pointer text-muted">Price history</summary>
                          <ul className="mt-1 space-y-0.5">
                            {history.get(p.id)!.map((h, i) => (
                              <li key={i} className="tabular flex justify-between text-muted">
                                <span>{formatDateTime(h.effective_from)}</span>
                                <span>{money(h.selling_price, false)} / cost {money(h.avg_cost, false)}</span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}
