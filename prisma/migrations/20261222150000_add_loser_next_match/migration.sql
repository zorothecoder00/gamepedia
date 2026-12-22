-- AlterTable
ALTER TABLE "matches" ADD COLUMN     "loserNextMatchId" TEXT,
ADD COLUMN     "loserNextMatchSlot" INTEGER;

-- CreateIndex
CREATE INDEX "matches_loserNextMatchId_idx" ON "matches"("loserNextMatchId");

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_loserNextMatchId_fkey" FOREIGN KEY ("loserNextMatchId") REFERENCES "matches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
