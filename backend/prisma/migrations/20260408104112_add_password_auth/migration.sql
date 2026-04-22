-- CreateEnum
CREATE TYPE "AuthProvider" AS ENUM ('google', 'password');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "authProvider" "AuthProvider" NOT NULL DEFAULT 'google',
ADD COLUMN     "passwordHash" TEXT;
