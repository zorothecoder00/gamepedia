-- AlterEnum
ALTER TYPE "DepositStatus" ADD VALUE 'REFUND_DUE';
ALTER TYPE "DepositStatus" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "wager_deposits" ADD COLUMN     "processedAt" TIMESTAMP(3),
ADD COLUMN     "processedByName" TEXT;
