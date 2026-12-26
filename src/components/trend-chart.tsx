"use client";

import {
  Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

// Chart steps validated for colour-blind separation and 3:1 contrast on white.
export const CHART = { bar: "#d17a0f", butchery: "#a8404f", profit: "#3b63b8" };

export interface TrendPoint {
  date: string;
  label: string;
  bar: number;
  butchery: number;
  profit: number;
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en-RW", { maximumFractionDigits: 0 });

export function TrendChart({ data }: { data: TrendPoint[] }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="25%">
          <CartesianGrid stroke="#eef1f5" vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#e2e7ef" }} tick={{ fontSize: 12, fill: "#64748b" }} />
          <YAxis
            tickFormatter={(v) => compact.format(v)}
            tickLine={false}
            axisLine={false}
            width={48}
            tick={{ fontSize: 12, fill: "#64748b" }}
          />
          <Tooltip
            cursor={{ fill: "rgba(15,23,42,0.04)" }}
            formatter={(v, name) => [`${full.format(Number(v))} RWF`, name]}
            contentStyle={{ borderRadius: 8, border: "1px solid #e2e7ef", fontSize: 13 }}
            labelStyle={{ fontWeight: 600, color: "#0f172a" }}
          />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: "#334155" }} />
          <Bar dataKey="bar" name="Bar revenue" stackId="rev" fill={CHART.bar} stroke="#fff" strokeWidth={2} />
          <Bar dataKey="butchery" name="Butchery revenue" stackId="rev" fill={CHART.butchery} stroke="#fff" strokeWidth={2} radius={[4, 4, 0, 0]} />
          <Line dataKey="profit" name="Profit after costs" stroke={CHART.profit} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} type="monotone" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
