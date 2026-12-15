export type SupportedCurrency = "XAF" | "USD" | "EUR" | "CAD";
export type ProductId =
  | "unique_bank_unlock"
  | "ai_token_pack_5"
  | "ai_token_pack_15";

export interface CatalogProduct {
  id: ProductId;
  name: string;
  tagline: string;
  description: string;
  credits: number;
  unlocksUnique: boolean;
  prices: Record<SupportedCurrency, number>;
}

export const SUPPORTED_CURRENCIES: readonly SupportedCurrency[] = [
  "XAF",
  "USD",
  "EUR",
  "CAD",
] as const;

export const SERVER_PAYMENT_CATALOG: readonly CatalogProduct[] = [
  {
    id: "unique_bank_unlock",
    name: "Unique Questions Bank",
    tagline: "Lifetime, once unlocked.",
    description:
      "Permanent one-time unlock for the deduplicated, CEFR-filtered (A1–C2) Listening & Reading question bank.",
    credits: 0,
    unlocksUnique: true,
    prices: { XAF: 8000, USD: 14, EUR: 13, CAD: 19 },
  },
  {
    id: "ai_token_pack_5",
    name: "AI Speaking Pack — 5 Credits",
    tagline:
      "Credits expire 12 months after purchase. New packs add a new batch and do not extend existing credits.",
    description: "5 prepaid AI Speaking evaluations for Tâche 1, 2, or 3.",
    credits: 5,
    unlocksUnique: false,
    prices: { XAF: 2500, USD: 5, EUR: 5, CAD: 7 },
  },
  {
    id: "ai_token_pack_15",
    name: "AI Speaking Pack — 15 Credits",
    tagline:
      "Credits expire 12 months after purchase. New packs add a new batch and do not extend existing credits.",
    description: "15 prepaid AI Speaking evaluations for Tâche 1, 2, or 3.",
    credits: 15,
    unlocksUnique: false,
    prices: { XAF: 6500, USD: 12, EUR: 11, CAD: 16 },
  },
] as const;

export function formatCatalogPrice(
  amount: number,
  currency: SupportedCurrency,
): string {
  return `${amount.toLocaleString("en-US")} ${currency}`;
}
