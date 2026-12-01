## ADDED Requirements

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
