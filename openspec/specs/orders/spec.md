# Orders Specification

## Purpose

Define customer order history, order detail, cancellation, ownership checks, and admin order status management.

## Requirements

### Requirement: Customer order history

The system SHALL allow authenticated customers to list only their own orders. Guest users and authenticated non-customer users MUST NOT access the customer order history endpoint.

#### Scenario: List my orders

- GIVEN a customer is authenticated
- WHEN `GET /orders` is called
- THEN the system returns paginated orders belonging to that customer.

#### Scenario: Guest cannot list customer orders

- GIVEN no customer is authenticated
- WHEN `GET /orders` is called
- THEN the system rejects the request as unauthenticated.

#### Scenario: Non-customer cannot list customer orders

- GIVEN an authenticated user does not have the customer role
- WHEN `GET /orders` is called
- THEN the system rejects the request as forbidden.

### Requirement: Customer order detail

The system SHALL allow authenticated customers to view details for their own orders. Order detail MUST include order header, item snapshots, delivery snapshot, amounts, status, and payment status.

#### Scenario: View my order

- GIVEN an order belongs to the authenticated customer
- WHEN `GET /orders/{orderId}` is called
- THEN the system returns order header, items, delivery snapshot, amounts, status, and payment status.

#### Scenario: Guest cannot view customer order detail

- GIVEN no customer is authenticated
- WHEN `GET /orders/{orderId}` is called
- THEN the system rejects the request as unauthenticated.

#### Scenario: Non-customer cannot view customer order detail

- GIVEN an authenticated user does not have the customer role
- WHEN `GET /orders/{orderId}` is called
- THEN the system rejects the request as forbidden.

### Requirement: Customer cancel order

The system SHALL allow authenticated customers to cancel their own orders only when status rules allow it. Successful customer cancellation MUST record status history and restore inventory for canceled order items.

#### Scenario: Cancel pending order

- GIVEN a customer's order is in a cancelable status
- WHEN `POST /orders/{orderId}/cancel` is called
- THEN the system changes status to canceled
- AND records status history
- AND restores inventory for the canceled order items.

#### Scenario: Cancel non-cancelable order

- GIVEN a customer's order is shipped, delivered, refunded, or otherwise not cancelable
- WHEN cancellation is requested
- THEN the system rejects the request with a business rule violation.

#### Scenario: Guest cannot cancel customer order

- GIVEN no customer is authenticated
- WHEN `POST /orders/{orderId}/cancel` is called
- THEN the system rejects the request as unauthenticated.

#### Scenario: Non-customer cannot cancel customer order

- GIVEN an authenticated user does not have the customer role
- WHEN `POST /orders/{orderId}/cancel` is called
- THEN the system rejects the request as forbidden.

### Requirement: Ownership check

The system SHALL prevent customers from accessing or mutating another customer's orders.

#### Scenario: Cross-customer order access

- GIVEN customer A is authenticated
- WHEN customer A requests customer B's order
- THEN the system rejects the request with forbidden or not found.

#### Scenario: Cross-customer order cancellation

- GIVEN customer A is authenticated
- WHEN customer A requests cancellation for customer B's order
- THEN the system rejects the request with forbidden or not found
- AND the system does not update order status, write status history, or restore inventory.

### Requirement: Admin order status update

The system SHALL allow admins to update order status through admin endpoints.

#### Scenario: Admin updates status

- GIVEN an authenticated admin submits a valid target status and note
- WHEN `PATCH /admin/orders/{orderId}/status` is called
- THEN the system updates the order status
- AND records order status history.

### Requirement: Order status transition rules

The system SHALL enforce allowed order status transitions.

#### Scenario: Invalid transition

- GIVEN an order is delivered
- WHEN an admin attempts to move it back to pending
- THEN the system rejects the transition with a business rule violation.

### Requirement: Online payment and fulfillment consistency

The system SHALL serialize cancellation, payment finalization, expiration, and fulfillment changes against the order. Cancellation or expiration of an unpaid simulated online order SHALL release its stock and voucher reservation once.

#### Scenario: Payment succeeds before order cancellation

- GIVEN a verified payment success wins the order transaction
- WHEN the order is subsequently canceled through normal order management
- THEN the operation is rejected pending a refund workflow.

#### Scenario: Expiration closes an unpaid order

- GIVEN the checkout deadline is reached without a successful eligible outcome
- WHEN reconciliation runs
- THEN it closes the order and releases the reservation in the same transaction.

### Requirement: Customer payment attempt history

Customer order detail SHALL include a bounded first page of read-only online payment attempts. The authenticated owner SHALL be able to request older attempts. Attempts SHALL include the attempt number where recorded, method, status, amount, currency, creation time, expiration when applicable, a successful charge reference when available, and relevant status transitions without internal audit data.

#### Scenario: Customer views a paid order with a failed attempt

- GIVEN a customer owns an order with a failed attempt and a successful retry
- WHEN the customer opens the order detail
- THEN the system returns the newest attempt first and identifies it as the latest
- AND the failed attempt remains visible with its recorded status.

#### Scenario: Customer requests an older page

- GIVEN more attempts exist than the first page can include
- WHEN the customer requests older attempts using the returned cursor
- THEN the system returns a bounded page without repeating the newest attempts
- AND rejects a cursor that does not belong to the requested customer's order.

#### Scenario: Customer views another customer's order or payment attempts

- GIVEN the order belongs to another customer
- WHEN the customer requests its payment history
- THEN the system denies access without returning attempt details.

#### Scenario: Customer views a COD order

- GIVEN a customer owns a COD order
- WHEN the customer opens the order detail
- THEN the existing COD status and order details are available.
