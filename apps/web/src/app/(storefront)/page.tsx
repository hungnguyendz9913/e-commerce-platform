import Homepage from "../../components/homepage";
import {
  hasCatalogBackend,
  listCatalogCategories,
  listCatalogProducts,
} from "@/lib/storefront/catalog.server";

export const metadata = {
  title: "Trang chủ",
};

export default function Page() {
  return hasCatalogBackend() ? <ProductionHomepage /> : <Homepage />;
}

async function ProductionHomepage() {
  const [categories, { products }] = await Promise.all([
    listCatalogCategories(),
    listCatalogProducts(),
  ]);
  return (
    <Homepage
      catalog={{
        categories: categories.slice(0, 3),
        products: products.slice(0, 4),
      }}
    />
  );
}
