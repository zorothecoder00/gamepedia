-- AlterTable
ALTER TABLE "players" ADD COLUMN     "name" TEXT;

-- AlterTable
ALTER TABLE "tournament_participants" ADD COLUMN     "pseudoUsed" TEXT;

-- CreateTable
CREATE TABLE "player_aliases" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "pseudo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "player_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "player_aliases_pseudo_key" ON "player_aliases"("pseudo");

-- CreateIndex
CREATE INDEX "player_aliases_playerId_idx" ON "player_aliases"("playerId");

-- AddForeignKey
ALTER TABLE "player_aliases" ADD CONSTRAINT "player_aliases_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
