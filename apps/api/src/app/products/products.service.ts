import { ConflictException, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { Prisma, DbClient } from '@e-commerce-platform/database';
import { prismaError, PrismaErrorCode } from '@e-commerce-platform/utils';
import {
  CreateProductDto,
  ListProductsQueryDto,
  ProductApprovalStatus,
  ProductImageDto,
  ProductSortField,
  ProductStatus,
  UpdateProductDto,
} from '@e-commerce-platform/api-contracts';
import {
  ProductWithRelations,
  ProductsRepository,
} from './products.repository';
import { TransactionService } from '@e-commerce-platform/database';
import { InventoryService } from '../inventory/inventory.service';
import { CategoryRepository } from '../categories/category.repository';

@Injectable()
export class ProductsService {
  constructor(
    private readonly productsRepository: ProductsRepository,
    private readonly transactionService: TransactionService,
    private readonly inventoryService: InventoryService,
    private readonly categoryRepository: CategoryRepository,
  ) {}

  async listAdminProducts(query: ListProductsQueryDto) {
    this.assertValidPriceRange(query);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where = this.buildProductWhere(query, false);
    const orderBy = this.buildProductOrderBy(query);

    const [products, total] = await this.productsRepository.listProducts(
      where,
      orderBy,
      page,
      limit,
    );

    return {
      data: products.map((product) => this.toAdminSummary(product)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async listPublicProducts(query: ListProductsQueryDto) {
    this.assertValidPriceRange(query);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where = this.buildProductWhere(query, true);
    if (query.categoryId && query.includeDescendants) {
      const categoryIds =
        await this.categoryRepository.findDescendantCategoryIds(query.categoryId);
      where.categoryId = { in: [query.categoryId, ...categoryIds] };
    }
    const orderBy = this.buildProductOrderBy(query);

    const [products, total] = await this.productsRepository.listProducts(
      where,
      orderBy,
      page,
      limit,
    );

    return {
      data: products.map((product) => this.toPublicSummary(product)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getAdminProduct(id: string) {
    const product = await this.productsRepository.findProductById(id);

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return {
      data: this.toAdminDetail(product),
    };
  }

  async getPublicProduct(id: string) {
    const product = await this.productsRepository.findPublicProductById(id);

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return {
      data: this.toPublicDetail(product),
    };
  }

  async createProduct(createProductDto: CreateProductDto) {
    try {
      const product = await this.transactionService.run(async (transaction) => {
        await this.assertActiveCategory(
          createProductDto.categoryId,
          transaction,
        );
        await this.assertUniqueSkuAndSlug(
          createProductDto.sku,
          createProductDto.slug,
          undefined,
          transaction,
        );

        const createdProduct = await this.productsRepository.createProduct(
          {
            sku: createProductDto.sku,
            name: createProductDto.name,
            slug: createProductDto.slug,
            description: createProductDto.description,
            price: createProductDto.price,
            categoryId: createProductDto.categoryId,
            status: createProductDto.status,
            approvalStatus: createProductDto.approvalStatus,
            images: this.createImagesInput(createProductDto.images),
          },
          transaction,
        );

        await this.inventoryService.initializeProductInventory(
          createdProduct.id,
          createProductDto.inventory,
          transaction,
        );

        return this.getProductOrThrow(createdProduct.id, transaction);
      });

      return {
        data: this.toAdminDetail(product),
      };
    } catch (error) {
      this.mapPrismaError(error);
      throw error;
    }
  }

  async updateProduct(id: string, updateProductDto: UpdateProductDto) {
    try {
      const product = await this.transactionService.run(async (transaction) => {
        const existingProduct = await this.getProductOrThrow(id, transaction);

        await this.validateProductUpdate(id, updateProductDto, transaction);

        const updatedProduct = await this.applyProductUpdate(
          id,
          updateProductDto,
          transaction,
        );

        if (updateProductDto.inventory !== undefined) {
          await this.inventoryService.updateProductInventoryFromAdminProduct(
            id,
            existingProduct.inventoryItem,
            updateProductDto.inventory,
            transaction,
          );
        }

        return updateProductDto.inventory === undefined
          ? updatedProduct
          : this.getProductOrThrow(id, transaction);
      });

      return {
        data: this.toAdminDetail(product),
      };
    } catch (error) {
      this.mapPrismaError(error);
      throw error;
    }
  }

  private async getProductOrThrow(id: string, client: DbClient) {
    const product = await this.productsRepository.findProductById(id, client);

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return product;
  }

  private async validateProductUpdate(
    productId: string,
    updateProductDto: UpdateProductDto,
    client: DbClient,
  ) {
    if (updateProductDto.categoryId) {
      await this.assertActiveCategory(updateProductDto.categoryId, client);
    }

    if (updateProductDto.sku || updateProductDto.slug) {
      await this.assertUniqueSkuAndSlug(
        updateProductDto.sku,
        updateProductDto.slug,
        productId,
        client,
      );
    }
  }

  private buildProductUpdateInput(
    updateProductDto: UpdateProductDto,
  ): Prisma.ProductUpdateArgs['data'] {
    return {
      sku: updateProductDto.sku,
      name: updateProductDto.name,
      slug: updateProductDto.slug,
      description: updateProductDto.description,
      price: updateProductDto.price,
      categoryId: updateProductDto.categoryId,
      status: updateProductDto.status,
      approvalStatus: updateProductDto.approvalStatus,
      images:
        updateProductDto.images === undefined
          ? undefined
          : {
              deleteMany: {},
              create: this.toImageCreateMany(updateProductDto.images),
            },
    };
  }

  private applyProductUpdate(
    id: string,
    updateProductDto: UpdateProductDto,
    client: DbClient,
  ) {
    return this.productsRepository.updateProduct(
      id,
      this.buildProductUpdateInput(updateProductDto),
      client,
    );
  }

  async deleteProduct(id: string) {
    try {
      return await this.transactionService.run(async (transaction) => {
        const product = await this.productsRepository.findProductDeleteInfo(
          id,
          transaction,
        );

        if (!product) {
          throw new NotFoundException('Product not found');
        }

        const hasProtectedReferences =
          product._count.cartItems > 0 ||
          product._count.orderItems > 0 ||
          product._count.inventoryMovements > 0;

        if (hasProtectedReferences) {
          const archivedProduct =
            await this.productsRepository.archiveProduct(id, transaction);

          return this.toArchivedDeleteResult(archivedProduct);
        }

        await this.productsRepository.deleteProduct(id, transaction);

        return {
          data: {
            deleted: true,
            archived: false,
            id,
          },
        };
      });
    } catch (error) {
      if (
        !prismaError(
          error,
          PrismaErrorCode.ForeignKeyConstraint,
        )
      ) {
        throw error;
      }

      return this.transactionService.run(async (transaction) => {
        const existingProduct =
          await this.productsRepository.findProductById(id, transaction);

        if (!existingProduct) {
          throw new NotFoundException('Product not found');
        }

        const archivedProduct =
          await this.productsRepository.archiveProduct(id, transaction);

        return this.toArchivedDeleteResult(archivedProduct);
      });
    }
  }

  private buildProductWhere(
    query: ListProductsQueryDto,
    publicOnly: boolean,
  ): Prisma.ProductWhereInput {
    const where: Prisma.ProductWhereInput = {};

    if (publicOnly) {
      where.status = ProductStatus.ACTIVE;
      where.approvalStatus = ProductApprovalStatus.APPROVED;
      where.category = {
        is: {
          status: ProductStatus.ACTIVE,
        },
      };
    } else {
      where.status = query.status;
      where.approvalStatus = query.approvalStatus;
    }

    if (query.q) {
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { sku: { contains: query.q, mode: 'insensitive' } },
        { slug: { contains: query.q, mode: 'insensitive' } },
      ];
    }

    if (query.categoryId) {
      where.categoryId = query.categoryId;
    }

    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      where.price = {
        gte: query.minPrice,
        lte: query.maxPrice,
      };
    }

    if (query.inStock !== undefined) {
      where.inventoryItem =
        this.productsRepository.buildInventoryAvailabilityFilter(
          query.inStock,
        );
    }

    return where;
  }

  private buildProductOrderBy(
    query: ListProductsQueryDto,
  ): Prisma.ProductOrderByWithRelationInput {
    const sortBy = query.sortBy ?? ProductSortField.CREATED_AT;
    const sortOrder = query.sortOrder ?? 'desc';

    return {
      [sortBy]: sortOrder,
    };
  }

  private async assertActiveCategory(categoryId: string, client: DbClient) {
    const category = await this.productsRepository.findActiveCategory(
      categoryId,
      client,
    );

    if (!category) {
      throw new NotFoundException('Active category not found');
    }
  }

  private async assertUniqueSkuAndSlug(
    sku?: string,
    slug?: string,
    excludedProductId?: string,
    client?: DbClient,
  ) {
    const conditions: Prisma.ProductWhereInput[] = [];

    if (sku) {
      conditions.push({ sku });
    }

    if (slug) {
      conditions.push({ slug });
    }

    if (conditions.length === 0) {
      return;
    }

    const existingProduct =
      await this.productsRepository.findProductBySkuOrSlug(
        conditions,
        excludedProductId,
        client,
      );

    if (!existingProduct) {
      return;
    }

    if (sku && existingProduct.sku === sku) {
      throw new ConflictException('SKU already exists');
    }

    throw new ConflictException('Slug already exists');
  }

  private createImagesInput(images?: ProductImageDto[]) {
    if (images === undefined) {
      return undefined;
    }

    return {
      create: this.toImageCreateMany(images),
    };
  }

  private toImageCreateMany(images: ProductImageDto[]) {
    const primaryImageIndexes = images
      .map((image, index) => (image.isPrimary ? index : -1))
      .filter((index) => index !== -1);

    if (primaryImageIndexes.length > 1) {
      throw new BadRequestException(
        'Only one primary product image is allowed',
      );
    }

    const primaryImageIndex =
      primaryImageIndexes[0] ?? (images.length > 0 ? 0 : -1);

    return images.map((image, index) => ({
      imageUrl: image.imageUrl,
      altText: image.altText,
      sortOrder: image.sortOrder ?? index,
      isPrimary: index === primaryImageIndex,
    }));
  }

  private mapPrismaError(error: unknown) {
    if (prismaError(error, PrismaErrorCode.UniqueConstraint)) {
      throw new ConflictException('Product SKU or slug already exists');
    }
  }

  private toAdminSummary(product: ProductWithRelations) {
    return {
      id: product.id,
      sku: product.sku,
      name: product.name,
      slug: product.slug,
      price: this.formatDecimal(product.price),
      status: product.status.toLowerCase(),
      approvalStatus: product.approvalStatus.toLowerCase(),
      category: this.toCategory(product.category),
      primaryImage: this.toPrimaryImage(product),
      stockQuantity: product.inventoryItem?.stockQuantity ?? 0,
      reservedQuantity: product.inventoryItem?.reservedQuantity ?? 0,
      createdAt: product.createdAt.toISOString(),
      updatedAt: product.updatedAt.toISOString(),
    };
  }

  private toAdminDetail(product: ProductWithRelations) {
    return {
      ...this.toAdminSummary(product),
      description: product.description,
      images: product.images.map((image) => ({
        id: image.id,
        imageUrl: image.imageUrl,
        altText: image.altText,
        sortOrder: image.sortOrder,
        isPrimary: image.isPrimary,
        createdAt: image.createdAt.toISOString(),
      })),
    };
  }

  private toPublicSummary(product: ProductWithRelations) {
    const availableQuantity = this.getAvailableQuantity(product);

    return {
      id: product.id,
      name: product.name,
      slug: product.slug,
      price: this.formatDecimal(product.price),
      category: this.toCategory(product.category),
      primaryImage: this.toPrimaryImage(product),
      inStock: availableQuantity > 0,
    };
  }

  private toPublicDetail(product: ProductWithRelations) {
    return {
      ...this.toPublicSummary(product),
      description: product.description,
      images: product.images.map((image) => ({
        id: image.id,
        imageUrl: image.imageUrl,
        altText: image.altText,
        sortOrder: image.sortOrder,
        isPrimary: image.isPrimary,
      })),
      availableQuantity: this.getAvailableQuantity(product),
    };
  }

  private toCategory(productCategory: ProductWithRelations['category']) {
    return {
      id: productCategory.id,
      name: productCategory.name,
      slug: productCategory.slug,
      status: productCategory.status.toLowerCase(),
    };
  }

  private toPrimaryImage(product: ProductWithRelations) {
    const primaryImage =
      product.images.find((image) => image.isPrimary) ?? product.images[0];

    if (!primaryImage) {
      return null;
    }

    return {
      id: primaryImage.id,
      imageUrl: primaryImage.imageUrl,
      altText: primaryImage.altText,
    };
  }

  private formatDecimal(value: unknown) {
    if (
      typeof value === 'object' &&
      value !== null &&
      'toString' in value &&
      typeof value.toString === 'function'
    ) {
      return value.toString();
    }

    return String(value);
  }

  async findProductForCart(productId: string) {
    return this.productsRepository.findProductForCart(productId);
  }

  private getAvailableQuantity(product: ProductWithRelations) {
    const stockQuantity = product.inventoryItem?.stockQuantity ?? 0;
    const reservedQuantity = product.inventoryItem?.reservedQuantity ?? 0;

    return Math.max(0, stockQuantity - reservedQuantity);
  }

  private assertValidPriceRange(query: ListProductsQueryDto) {
    if (
      query.minPrice !== undefined &&
      query.maxPrice !== undefined &&
      query.minPrice > query.maxPrice
    ) {
      throw new BadRequestException(
        'minPrice must be less than or equal to maxPrice',
      );
    }
  }

  private toArchivedDeleteResult(product: ProductWithRelations) {
    return {
      data: {
        deleted: false,
        archived: true,
        product: this.toAdminDetail(product),
      },
    };
  }
}
