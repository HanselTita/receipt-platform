/*
  Warnings:

  - A unique constraint covering the columns `[businessId,clientRequestId]` on the table `Receipt` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Receipt" ADD COLUMN     "clientRequestId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_businessId_clientRequestId_key" ON "Receipt"("businessId", "clientRequestId");
