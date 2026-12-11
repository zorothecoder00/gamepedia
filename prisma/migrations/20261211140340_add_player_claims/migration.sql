-- CreateEnum
CREATE TYPE "PlayerClaimStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "player_claims" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "status" "PlayerClaimStatus" NOT NULL DEFAULT 'PENDING',
    "message" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "player_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "player_claims_status_idx" ON "player_claims"("status");

-- CreateIndex
CREATE INDEX "player_claims_playerId_idx" ON "player_claims"("playerId");

-- CreateIndex
CREATE INDEX "player_claims_userId_idx" ON "player_claims"("userId");

-- AddForeignKey
ALTER TABLE "player_claims" ADD CONSTRAINT "player_claims_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_claims" ADD CONSTRAINT "player_claims_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_claims" ADD CONSTRAINT "player_claims_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
