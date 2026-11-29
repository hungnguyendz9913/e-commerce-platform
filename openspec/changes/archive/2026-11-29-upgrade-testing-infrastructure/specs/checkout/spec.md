## MODIFIED Requirements

### Requirement: Delivery info validation

The system SHALL require a delivery information object with a valid recipient name, phone, and shipping address for checkout.

#### Scenario: Missing delivery info

- GIVEN checkout delivery information is omitted, null, an array, or missing required fields
- WHEN `POST /checkout` or `POST /checkout/validate` is submitted
- THEN the system rejects the request with HTTP 400
- AND the cart, inventory, orders, and voucher redemptions remain unchanged.
