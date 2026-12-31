-- CreateEnum
CREATE TYPE "DeliveryMethod" AS ENUM ('STANDARD', 'URGENT');

-- CreateEnum
CREATE TYPE "Courier" AS ENUM ('POSTEX', 'LEOPARDS', 'OTHER');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "courier" "Courier",
ADD COLUMN     "deliveryMethod" "DeliveryMethod" NOT NULL DEFAULT 'STANDARD';

