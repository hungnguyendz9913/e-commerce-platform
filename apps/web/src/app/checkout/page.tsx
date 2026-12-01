import CheckoutPageClient from "@/components/commerce/checkout-page-client";

import { isMockPaymentEnabled } from "@/lib/commerce/payment-server";

export const metadata = {
  title: "Thanh toán | ShopVN",
};

export default async function CheckoutPage() {
  return <CheckoutPageClient mockPaymentEnabled={await isMockPaymentEnabled()} />;
}
