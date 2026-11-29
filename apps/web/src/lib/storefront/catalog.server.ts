import { getApiBaseUrl } from "@/lib/auth/api";
import {
  formatVnd,
  getCatalogProduct as getFixtureProduct,
  listCatalogCategories as listFixtureCategories,
  listCatalogProducts as listFixtureProducts,
  listRelatedProducts as listFixtureRelatedProducts,
  normalizeCatalogQuery,
  toProductApiQuery,
  type CatalogCategory,
  type CatalogImage,
  type CatalogPagination,
  type CatalogProductDetail,
  type CatalogProductSummary,
  type CatalogProductsResult,
  type CatalogSearchParams,
} from "./catalog";

type ApiCategory = Pick<CatalogCategory, "id" | "name" | "slug"> & {
  parentId: string | null;
};

type ApiImage = Omit<CatalogImage, "altText"> & { altText: string | null };

type ApiProduct = Pick<
  CatalogProductSummary,
  "id" | "name" | "slug" | "category" | "inStock"
> & {
  price: string;
  primaryImage: ApiImage | null;
};

type ApiProductDetail = ApiProduct & {
  description: string | null;
  images: ApiImage[];
  availableQuantity: number;
};

type ApiProductList = { data: ApiProduct[]; meta: CatalogPagination };

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function hasCatalogBackend() {
  return Boolean(
    process.env["SHOPVN_API_BASE_URL"] ??
      process.env["NEXT_PUBLIC_API_BASE_URL"],
  );
}

function catalogFetch(path: string) {
  return fetch(getApiBaseUrl() + path, { cache: "no-store" });
}

async function readCatalogResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new Error("Catalog API returned HTTP " + response.status);
  }

  return response.json() as Promise<T>;
}

function toImage(image: ApiImage, productName: string): CatalogImage {
  return { ...image, altText: image.altText ?? productName };
}

function toProduct(product: ApiProduct): CatalogProductSummary {
  const price = Number(product.price);
  return {
    ...product,
    price,
    formattedPrice: formatVnd(price),
    primaryImage:
      product.primaryImage && toImage(product.primaryImage, product.name),
    stockQuantity: null,
  };
}

export async function listCatalogCategories(): Promise<CatalogCategory[]> {
  if (!hasCatalogBackend()) return listFixtureCategories();

  const { data } = await readCatalogResponse<{ data: ApiCategory[] }>(
    await catalogFetch("/categories"),
  );
  const byId = new Map<string, CatalogCategory>(
    data.map(({ parentId, ...category }) => [
      category.id,
      {
        ...category,
        parentId: parentId ?? undefined,
        productCount: null,
        children: [],
      },
    ]),
  );

  const roots: CatalogCategory[] = [];
  for (const category of byId.values()) {
    const parent = category.parentId && byId.get(category.parentId);
    if (parent) {
      parent.children.push(category);
    } else {
      roots.push(category);
    }
  }
  return roots;
}

async function fetchProducts(
  query: CatalogProductsResult["apiQuery"],
  includeDescendants = false,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  if (includeDescendants) params.set("includeDescendants", "true");
  return readCatalogResponse<ApiProductList>(
    await catalogFetch("/products?" + params),
  );
}

export async function listCatalogProducts(
  searchParams: CatalogSearchParams = {},
): Promise<CatalogProductsResult> {
  if (!hasCatalogBackend()) return listFixtureProducts(searchParams);

  const query = normalizeCatalogQuery(searchParams);
  const apiQuery = toProductApiQuery(query);
  if (
    (query.category && !uuid.test(query.category)) ||
    (query.minPrice !== undefined &&
      query.maxPrice !== undefined &&
      query.minPrice > query.maxPrice)
  ) {
    return {
      products: [],
      pagination: { page: 1, limit: query.limit, total: 0, totalPages: 1 },
      query: { ...query, page: 1 },
      apiQuery: { ...apiQuery, page: 1 },
    };
  }

  const includeDescendants = Boolean(query.category);
  let result = await fetchProducts(apiQuery, includeDescendants);
  const page = Math.min(query.page, Math.max(1, result.meta.totalPages));
  if (page < query.page && result.meta.total > 0) {
    result = await fetchProducts({ ...apiQuery, page }, includeDescendants);
  }

  return {
    products: result.data.map(toProduct),
    pagination: {
      ...result.meta,
      page,
      totalPages: Math.max(1, result.meta.totalPages),
    },
    query: { ...query, page },
    apiQuery: { ...apiQuery, page },
  };
}

export async function getCatalogProduct(
  id: string,
): Promise<CatalogProductDetail | null> {
  if (!hasCatalogBackend()) return getFixtureProduct(id);
  if (!uuid.test(id)) return null;

  const response = await catalogFetch("/products/" + encodeURIComponent(id));
  if (response.status === 404) return null;
  const { data } = await readCatalogResponse<{ data: ApiProductDetail }>(
    response,
  );

  return {
    ...toProduct(data),
    description: data.description ?? "",
    images: data.images.map((image) => toImage(image, data.name)),
    stockQuantity: data.availableQuantity,
  };
}

export async function listRelatedProducts(
  product: CatalogProductDetail,
): Promise<CatalogProductSummary[]> {
  if (!hasCatalogBackend()) return listFixtureRelatedProducts(product);

  const { data } = await fetchProducts({
    categoryId: product.category.id,
    page: 1,
    limit: 5,
    sortBy: "createdAt",
    sortOrder: "desc",
  });

  return data
    .filter(({ id }) => id !== product.id)
    .slice(0, 4)
    .map(toProduct);
}
