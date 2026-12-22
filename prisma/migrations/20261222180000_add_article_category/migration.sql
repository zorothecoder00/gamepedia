-- CreateEnum
CREATE TYPE "ArticleCategory" AS ENUM ('RESULTATS', 'ANALYSE', 'ANNONCE', 'PORTRAIT', 'ACTUALITE');

-- AlterTable
ALTER TABLE "articles" ADD COLUMN     "category" "ArticleCategory" NOT NULL DEFAULT 'ACTUALITE';
