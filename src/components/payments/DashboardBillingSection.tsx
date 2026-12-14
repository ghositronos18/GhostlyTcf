"use client";

import { Suspense, useState } from "react";
import type { CatalogProduct, ProductId } from "@/lib/payments-catalog";
import { FlutterwaveCheckout } from "./FlutterwaveCheckout";
import { PaymentStatusBanner } from "./PaymentStatusBanner";

interface DashboardBillingSectionProps {
  products: readonly CatalogProduct[];
  hasUniqueBank: boolean;
  defaultProductId?: ProductId;
  showCheckout?: boolean;
}

export function DashboardBillingSection({
  products,
  hasUniqueBank,
  defaultProductId,
  showCheckout = true,
}: DashboardBillingSectionProps) {
  const [activeTxRef, setActiveTxRef] = useState<string | null>(null);
  const [promptHint, setPromptHint] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <Suspense fallback={null}>
        <PaymentStatusBanner
          activeTxRef={activeTxRef}
          promptHint={promptHint}
        />
      </Suspense>

      {showCheckout ? (
        <FlutterwaveCheckout
          products={products}
          hasUniqueBank={hasUniqueBank}
          defaultProductId={defaultProductId}
          onPendingTxRef={(txRef, message) => {
            setActiveTxRef(txRef);
            setPromptHint(message ?? null);
          }}
        />
      ) : null}
    </div>
  );
}
