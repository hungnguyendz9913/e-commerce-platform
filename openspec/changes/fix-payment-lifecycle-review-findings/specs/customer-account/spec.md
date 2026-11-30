## MODIFIED Requirements

### Requirement: Customer order detail and status presentation
The web app SHALL provide customer order detail pages backed by the existing customer order detail and cancellation contracts.

#### Scenario: Order detail renders complete order information
- **WHEN** an authenticated customer opens one of their order detail pages
- **THEN** the web app displays order header, item snapshots, delivery snapshot, amount breakdown, order status, payment status, and payment method information when present.

#### Scenario: Order status timeline
- **WHEN** an order is in a fulfillment status with a known progression
- **THEN** the detail page presents the current order state with status badges and a progress or timeline treatment consistent with the Figma reference.

#### Scenario: Canceled or refunded order status
- **WHEN** an order is canceled or refunded
- **THEN** the detail page presents a terminal status treatment instead of implying active delivery progress.

#### Scenario: Order not found or inaccessible
- **WHEN** the order detail API returns not found, forbidden, or unauthorized
- **THEN** the web app displays the appropriate not-found, forbidden, or unauthorized handling without exposing another customer's order data.

#### Scenario: Cancel eligible order
- **WHEN** the customer cancels an eligible order and submits a valid reason when required
- **THEN** the web app calls the existing customer order cancellation contract
- **AND** refreshes the visible order status from backend-confirmed data.

#### Scenario: Non-cancelable order hides cancel action
- **WHEN** an order status is not cancelable by the customer
- **THEN** the web app does not present a customer cancel action.

#### Scenario: Order detail shows payment attempt history

- GIVEN the order has online payment attempts
- WHEN the customer opens its detail page
- THEN the web app shows the latest attempt and earlier attempts with their own statuses, payment terms, and customer-visible history
- AND lets the customer load older attempts when another page is available.
