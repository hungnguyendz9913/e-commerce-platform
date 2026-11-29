## MODIFIED Requirements

### Requirement: Public product detail page
The system SHALL expose a public storefront product detail page for visible products and, where enabled by customer commerce, product quantity and add-to-cart controls backed by authenticated customer cart APIs.

#### Scenario: Product detail renders visible product
- **WHEN** a shopper visits `/products/{id}` for a visible product
- **THEN** the page displays breadcrumb navigation, product gallery, product name, SKU when available, category, price, stock status, description, and related products when available.

#### Scenario: Product detail uses public product contract
- **WHEN** the detail page loads product data
- **THEN** it uses the existing public product detail contract when available
- **AND** any temporary product data is isolated behind the same typed storefront catalog data boundary as listing data.

#### Scenario: Hidden or missing product shows not-found state
- **WHEN** a shopper visits `/products/{id}` for a missing or non-public product
- **THEN** the page displays a product-not-found state or invokes the App Router not-found flow
- **AND** it provides navigation back to the product listing.

#### Scenario: Product detail adds selected quantity to cart
- **GIVEN** an authenticated customer views an in-stock product detail page
- **WHEN** the customer selects a valid quantity and adds the item to cart
- **THEN** the web app calls the authenticated customer cart API through the commerce service boundary
- **AND** reflects success or backend validation errors.

#### Scenario: Product detail respects stock quantity
- **GIVEN** product detail stock information is available
- **WHEN** the customer adjusts quantity
- **THEN** the quantity control prevents obvious values below one or above visible stock
- **AND** backend stock validation remains authoritative.

#### Scenario: The first quantity edit is applied after navigation

- **GIVEN** a shopper opens an in-stock product detail page
- **WHEN** the purchase controls become interactive and the shopper enters a valid quantity
- **THEN** the storefront sends that quantity to the cart API.
