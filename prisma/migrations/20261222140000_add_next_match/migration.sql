-- AlterTable
ALTER TABLE "matches" ADD COLUMN     "nextMatchId" TEXT,
ADD COLUMN     "nextMatchSlot" INTEGER;

-- CreateIndex
CREATE INDEX "matches_nextMatchId_idx" ON "matches"("nextMatchId");

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_nextMatchId_fkey" FOREIGN KEY ("nextMatchId") REFERENCES "matches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
