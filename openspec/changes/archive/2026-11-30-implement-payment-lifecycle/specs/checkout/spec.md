## MODIFIED Requirements

### Requirement: Create order from cart

The system SHALL create an order from the customer's active cart only after all checkout validations pass, and SHALL persist totals recalculated inside the checkout transaction.

#### Scenario: Successful COD checkout

- GIVEN checkout validation passes and paymentMethod is `COD`
- WHEN `POST /checkout` is called
- THEN the system creates an order with order items containing snapshots
- AND marks the cart as checked_out
- AND returns the created order.

#### Scenario: Successful Momo/VNPay checkout

- GIVEN demo payments are enabled and a legacy client selects `MOMO` or `VNPAY`
- WHEN checkout validation passes and the client creates an order
- THEN the API creates a simulated payment attempt and returns a local mock gateway URL.

#### Scenario: Successful demo checkout

- GIVEN checkout validation passes, demo payments are enabled and paymentProvider is `MOCK`
- WHEN `POST /checkout` is called
- THEN the system creates an order
- AND creates a payment record with status `PENDING`
- AND returns a local mock gateway URL.

#### Scenario: Demo payment is disabled

- GIVEN checkout selects simulated payment while demo mode is disabled
- WHEN checkout validation or creation is requested
- THEN the system rejects the request without reserving inventory, consuming vouchers, or creating orders.

#### Scenario: Successful checkout with voucher

- GIVEN checkout validation passes with a valid voucher code
- WHEN `POST /checkout` is called
- THEN the system creates an order whose discount and total amounts reflect the voucher discount recalculated inside the transaction
- AND creates the voucher redemption in the same transaction.

#### Scenario: Cart is empty at checkout

- GIVEN the customer's active cart has no items
- WHEN `POST /checkout` is called
- THEN the system rejects the request with a business rule violation.

### Requirement: Delivery info validation

The system SHALL require a delivery information object with a valid recipient name, phone, and shipping address for checkout.

#### Scenario: Missing delivery info

- GIVEN checkout delivery information is omitted, null, an array, or missing required fields
- WHEN `POST /checkout` or `POST /checkout/validate` is submitted
- THEN the system rejects the request with HTTP 400
- AND the cart, inventory, orders, and voucher redemptions remain unchanged.

