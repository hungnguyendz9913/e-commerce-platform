import '@fontsource-variable/montserrat';
import './global.css';

export const metadata = {
  title: {
    default: "ShopVN",
    template: "%s | ShopVN",
  },
  description: "ShopVN storefront, customer account, checkout, and admin.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
