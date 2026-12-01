ALTER TABLE "orders" ADD COLUMN "payment_deadline" TIMESTAMP(3);
ALTER TABLE "voucher_redemptions" ADD COLUMN "released_at" TIMESTAMP(3);
ALTER TABLE "payments" ADD COLUMN "attempt" INTEGER,
    ADD COLUMN "expires_at" TIMESTAMP(3);

CREATE UNIQUE INDEX "payments_order_id_attempt_key" ON "payments"("order_id", "attempt");
CREATE UNIQUE INDEX "payments_provider_external_payment_id_key" ON "payments"("provider", "external_payment_id");
CREATE INDEX "orders_status_payment_deadline_idx" ON "orders"("status", "payment_deadline");

CREATE UNIQUE INDEX "payments_single_active_mock_attempt"
    ON "payments"("order_id")
    WHERE "provider" = 'mock' AND "status" IN ('pending', 'processing');

ALTER TABLE "payments" ADD CONSTRAINT "payments_mock_session_fields"
    CHECK ("provider" <> 'mock' OR (
        "attempt" IS NOT NULL AND "attempt" > 0 AND
        "external_payment_id" IS NOT NULL AND "expires_at" IS NOT NULL AND
        "amount" >= 0 AND "currency" = 'VND'
    ));

CREATE FUNCTION "keep_mock_payment_terms"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD."provider" = 'mock' AND (
        NEW."order_id", NEW."provider", NEW."method", NEW."amount", NEW."currency",
        NEW."attempt", NEW."external_payment_id", NEW."expires_at"
    ) IS DISTINCT FROM (
        OLD."order_id", OLD."provider", OLD."method", OLD."amount", OLD."currency",
        OLD."attempt", OLD."external_payment_id", OLD."expires_at"
    ) THEN
        RAISE EXCEPTION 'Mock payment attempt terms are immutable';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER "payments_keep_mock_terms" BEFORE UPDATE ON "payments"
    FOR EACH ROW EXECUTE FUNCTION "keep_mock_payment_terms"();

CREATE TABLE "payment_status_histories" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "from_status" "payment_status",
    "to_status" "payment_status" NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "payment_status_histories_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_status_histories_payment_id_fkey" FOREIGN KEY ("payment_id")
        REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "payment_status_histories_payment_id_created_at_idx"
    ON "payment_status_histories"("payment_id", "created_at");

CREATE TABLE "mock_payment_sessions" (
    "payment_id" UUID NOT NULL,
    "outcome" "payment_status",
    "decided_at" TIMESTAMP(3),
    CONSTRAINT "mock_payment_sessions_pkey" PRIMARY KEY ("payment_id"),
    CONSTRAINT "mock_payment_sessions_payment_id_fkey" FOREIGN KEY ("payment_id")
        REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "mock_payment_sessions_outcome_valid" CHECK (
        ("outcome" IS NULL AND "decided_at" IS NULL) OR
        ("outcome" IS NOT NULL AND "outcome" IN ('succeeded', 'failed', 'canceled', 'expired') AND "decided_at" IS NOT NULL)
    )
);
