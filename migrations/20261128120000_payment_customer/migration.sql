-- Payments a storefront account started or opened while signed in appear in that account.
-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "customer" TEXT;

-- CreateIndex
CREATE INDEX "Payment_customer_idx" ON "Payment"("customer");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_customer_fkey" FOREIGN KEY ("customer") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
