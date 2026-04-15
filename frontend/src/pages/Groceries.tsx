import { useMemo, useState } from "react";
import { CalendarDays, MapPin, ShoppingBasket, TrendingUp } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrencyPKR, formatDatePK } from "@/lib/format";

type RateItem = {
  name: string;
  unit: string;
  min: number;
  max: number;
};

type ProvinceRateList = {
  province: string;
  updatedAt: string;
  notes: string;
  items: RateItem[];
};

const RATE_LISTS: ProvinceRateList[] = [
  {
    province: "Punjab",
    updatedAt: "2026-04-12",
    notes: "Indicative urban retail range (PKR).",
    items: [
      { name: "Wheat Flour (Atta)", unit: "20kg", min: 2650, max: 3000 },
      { name: "Rice (Basmati)", unit: "1kg", min: 340, max: 480 },
      { name: "Sugar", unit: "1kg", min: 155, max: 190 },
      { name: "Ghee/Cooking Oil", unit: "1L", min: 520, max: 670 },
      { name: "Chicken", unit: "1kg", min: 580, max: 760 },
      { name: "Eggs", unit: "Dozen", min: 270, max: 370 },
      { name: "Milk", unit: "1L", min: 200, max: 250 },
      { name: "Potato", unit: "1kg", min: 75, max: 125 },
    ],
  },
  {
    province: "Sindh",
    updatedAt: "2026-04-12",
    notes: "Indicative urban retail range (PKR).",
    items: [
      { name: "Wheat Flour (Atta)", unit: "20kg", min: 2700, max: 3050 },
      { name: "Rice (Basmati)", unit: "1kg", min: 360, max: 500 },
      { name: "Sugar", unit: "1kg", min: 160, max: 195 },
      { name: "Ghee/Cooking Oil", unit: "1L", min: 540, max: 690 },
      { name: "Chicken", unit: "1kg", min: 600, max: 790 },
      { name: "Eggs", unit: "Dozen", min: 280, max: 380 },
      { name: "Milk", unit: "1L", min: 210, max: 260 },
      { name: "Potato", unit: "1kg", min: 80, max: 130 },
    ],
  },
  {
    province: "Balochistan",
    updatedAt: "2026-04-12",
    notes: "Indicative retail range; transport cost can widen spread.",
    items: [
      { name: "Wheat Flour (Atta)", unit: "20kg", min: 2750, max: 3200 },
      { name: "Rice (Basmati)", unit: "1kg", min: 380, max: 520 },
      { name: "Sugar", unit: "1kg", min: 165, max: 205 },
      { name: "Ghee/Cooking Oil", unit: "1L", min: 560, max: 730 },
      { name: "Chicken", unit: "1kg", min: 620, max: 840 },
      { name: "Eggs", unit: "Dozen", min: 290, max: 390 },
      { name: "Milk", unit: "1L", min: 220, max: 280 },
      { name: "Potato", unit: "1kg", min: 90, max: 145 },
    ],
  },
  {
    province: "KPK",
    updatedAt: "2026-04-12",
    notes: "Indicative urban retail range (PKR).",
    items: [
      { name: "Wheat Flour (Atta)", unit: "20kg", min: 2680, max: 3100 },
      { name: "Rice (Basmati)", unit: "1kg", min: 350, max: 490 },
      { name: "Sugar", unit: "1kg", min: 158, max: 198 },
      { name: "Ghee/Cooking Oil", unit: "1L", min: 535, max: 700 },
      { name: "Chicken", unit: "1kg", min: 590, max: 800 },
      { name: "Eggs", unit: "Dozen", min: 275, max: 375 },
      { name: "Milk", unit: "1L", min: 205, max: 255 },
      { name: "Potato", unit: "1kg", min: 78, max: 128 },
    ],
  },
];

function formatPKR(value: number) {
  return formatCurrencyPKR(value);
}

function midpoint(item: RateItem) {
  return Math.round((item.min + item.max) / 2);
}

export function Groceries() {
  const [activeProvince, setActiveProvince] = useState("Punjab");

  const current = useMemo(() => {
    return RATE_LISTS.find((entry) => entry.province === activeProvince) || RATE_LISTS[0];
  }, [activeProvince]);

  const stats = useMemo(() => {
    const averageMidpoint = Math.round(
      current.items.reduce((sum, item) => sum + midpoint(item), 0) / current.items.length
    );

    const widestSpread = current.items.reduce((best, item) => {
      const spread = item.max - item.min;
      if (!best || spread > best.spread) {
        return { name: item.name, spread };
      }
      return best;
    }, null as { name: string; spread: number } | null);

    return {
      averageMidpoint,
      widestSpread,
    };
  }, [current]);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <Card className="border-border/50 shadow-sm bg-gradient-to-r from-primary/10 via-background to-background border-border/60">
        <CardContent className="pt-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="text-3xl font-bold tracking-tight inline-flex items-center gap-2">
                <ShoppingBasket className="w-7 h-7" /> Grocery Rate List
              </h1>
              <p className="text-muted-foreground mt-1">
                Province-wise retail ranges for household budget planning.
              </p>
            </div>

            <div className="w-full md:w-72">
              <label htmlFor="province" className="mb-2 block text-sm font-medium text-muted-foreground">
                Select Province
              </label>
              <select
                id="province"
                value={activeProvince}
                onChange={(event) => setActiveProvince(event.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
              >
                {RATE_LISTS.map((entry) => (
                  <option key={entry.province} value={entry.province}>
                    {entry.province}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="border-border/50 shadow-sm border-border/60">
          <CardContent className="pt-6">
            <p className="text-xs uppercase tracking-wide text-muted-foreground inline-flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5" /> Province
            </p>
            <p className="mt-2 text-2xl font-semibold">{current.province}</p>
          </CardContent>
        </Card>

        <Card className="border-border/50 shadow-sm border-border/60">
          <CardContent className="pt-6">
            <p className="text-xs uppercase tracking-wide text-muted-foreground inline-flex items-center gap-2">
              <CalendarDays className="h-3.5 w-3.5" /> Updated
            </p>
            <p className="mt-2 text-2xl font-semibold">{formatDatePK(current.updatedAt)}</p>
          </CardContent>
        </Card>

        <Card className="border-border/50 shadow-sm border-border/60">
          <CardContent className="pt-6">
            <p className="text-xs uppercase tracking-wide text-muted-foreground inline-flex items-center gap-2">
              <TrendingUp className="h-3.5 w-3.5" /> Basket Midpoint
            </p>
            <p className="mt-2 text-2xl font-semibold">{formatPKR(stats.averageMidpoint)}</p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/50 shadow-sm border-border/60">
        <CardHeader>
          <CardTitle>{current.province} Rate List</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="mb-3 rounded-md border bg-secondary/20 px-3 py-2 text-sm text-amber-600/90 dark:text-amber-500 font-medium">
            Note: These are static demonstration estimates. A live data feed integration is required for real-time accurate province rates.
            {stats.widestSpread ? (
              <span className="ml-2 text-muted-foreground font-normal">
                Highest spread: <span className="font-medium text-foreground">{stats.widestSpread.name}</span>
                <span className="ml-1">({formatPKR(stats.widestSpread.spread)})</span>
              </span>
            ) : null}
          </div>

          {/* Desktop view */}
          <div className="hidden md:block overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-secondary/40 text-left">
                <tr>
                  <th className="px-4 py-3 font-medium">Item</th>
                  <th className="px-4 py-3 font-medium">Unit</th>
                  <th className="px-4 py-3 font-medium">Min Rate</th>
                  <th className="px-4 py-3 font-medium">Max Rate</th>
                  <th className="px-4 py-3 font-medium">Midpoint</th>
                </tr>
              </thead>
              <tbody>
                {current.items.map((item) => (
                  <tr key={`${current.province}-${item.name}`} className="border-t transition hover:bg-secondary/20">
                    <td className="px-4 py-3 font-medium">{item.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{item.unit}</td>
                    <td className="px-4 py-3">{formatPKR(item.min)}</td>
                    <td className="px-4 py-3">{formatPKR(item.max)}</td>
                    <td className="px-4 py-3">{formatPKR(midpoint(item))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile view */}
          <div className="md:hidden grid grid-cols-1 border rounded-lg bg-background">
            {current.items.map((item) => (
              <div
                key={`${current.province}-${item.name}-mobile`}
                className="border-b border-border/50 p-4 last:border-0 hover:bg-secondary/20 transition-colors"
              >
                <div className="flex items-start justify-between">
                  <span className="font-medium">{item.name}</span>
                  <span className="text-sm text-muted-foreground bg-secondary/30 px-2 py-0.5 rounded">{item.unit}</span>
                </div>
                <div className="mt-3 flex items-center justify-between text-sm">
                  <div className="flex flex-col">
                    <span className="text-xs text-muted-foreground uppercase tracking-wider">Min</span>
                    <span className="font-medium text-foreground">{formatPKR(item.min)}</span>
                  </div>
                  <div className="flex flex-col hidden sm:flex">
                    <span className="text-xs text-muted-foreground uppercase tracking-wider text-center">Midpoint</span>
                    <span className="font-medium text-muted-foreground">{formatPKR(midpoint(item))}</span>
                  </div>
                  <div className="flex flex-col text-right">
                    <span className="text-xs text-muted-foreground uppercase tracking-wider">Max</span>
                    <span className="font-medium text-foreground">{formatPKR(item.max)}</span>
                  </div>
                </div>
                <div className="flex justify-between items-center sm:hidden mt-2 pt-2 border-t border-border/30">
                  <span className="text-xs text-muted-foreground uppercase tracking-wider">Midpoint</span>
                  <span className="font-medium text-muted-foreground text-sm">{formatPKR(midpoint(item))}</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="border-border/50 shadow-sm border-border/60">
        <CardContent className="pt-6 text-sm text-muted-foreground">
          Tip: these are indicative planning ranges. Next, we can connect this page with live district market feeds and alerting.
        </CardContent>
      </Card>
    </div>
  );
}
