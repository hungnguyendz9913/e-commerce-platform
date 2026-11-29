## MODIFIED Requirements

### Requirement: Admin product management frontend
The web app SHALL provide product management screens backed by existing admin product and category contracts.

#### Scenario: Product list renders
- **WHEN** an authenticated admin opens `/admin/products`
- **THEN** the web app retrieves the admin product list
- **AND** displays product identity, image, SKU, category, price, inventory summary, product status, approval status, and management actions.

#### Scenario: Product list filters and pagination
- **WHEN** an admin searches, filters, sorts, or paginates products
- **THEN** the web app uses supported admin product query parameters
- **AND** updates the table with backend-confirmed results and pagination metadata.

#### Scenario: Product create and edit
- **WHEN** an admin submits valid create or edit product data
- **THEN** the web app calls the existing admin product create or update contract
- **AND** refreshes visible product data from the backend response or a list reload.

#### Scenario: Product delete or archive confirmation
- **WHEN** an admin chooses to delete or archive a product
- **THEN** the web app asks for confirmation before calling the existing admin product delete contract
- **AND** reflects backend-confirmed delete or archive behavior after success.

#### Scenario: Product mutation errors
- **WHEN** product create, update, or delete fails validation, conflicts, business rules, or network errors
- **THEN** the web app displays actionable field or form errors
- **AND** does not mutate production UI as if the backend accepted the change.

#### Scenario: Product list reads from the deployed API

- **GIVEN** ShopVN is deployed with a separate internal API origin
- **WHEN** an authenticated admin opens the product list
- **THEN** the web server forwards the admin session to the configured API origin
- **AND** the list renders the returned products.

#### Scenario: An unrelated product edit preserves concurrent stock changes

- **GIVEN** an admin opens a product editor and stock changes before the form is saved
- **WHEN** the admin saves fields other than stock or reserved quantity
- **THEN** the update preserves the inventory values currently stored by the backend.

### Requirement: Admin order management frontend
The web app SHALL provide admin order list, order detail, and status update UI backed by existing admin order contracts.

#### Scenario: Admin order list renders
- **WHEN** an authenticated admin opens `/admin/orders`
- **THEN** the page displays order number, customer, total, order status, payment status, creation date, and detail navigation.

#### Scenario: Admin order filters
- **WHEN** an admin searches or filters orders by supported order or payment status fields
- **THEN** the web app uses supported backend query parameters
- **AND** preserves pagination metadata from the backend.

#### Scenario: Admin order detail renders
- **WHEN** an admin opens `/admin/orders/{orderId}`
- **THEN** the page displays order header, item snapshots, delivery snapshot, amount breakdown, payment information, customer information, note when available, and current statuses.

#### Scenario: Admin order status update
- **WHEN** an admin submits an allowed order status transition and optional note
- **THEN** the web app calls the existing admin order status update contract
- **AND** refreshes list or detail status from backend-confirmed data.

#### Scenario: Invalid order transition
- **WHEN** the backend rejects an order status update
- **THEN** the web app displays the business-rule error
- **AND** preserves the last backend-confirmed order status.

#### Scenario: An administrator fulfills a customer order

- **GIVEN** a customer completed a COD checkout in the storefront
- **WHEN** an administrator finds the order, opens its detail, and submits an allowed status
- **THEN** the page reflects the persisted status and the customer sees the same state in order history.
