-- AlterTable
ALTER TABLE "Story" ADD COLUMN     "previousStoryId" TEXT,
ADD COLUMN     "whatsNew" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Story_previousStoryId_key" ON "Story"("previousStoryId");

-- AddForeignKey
ALTER TABLE "Story" ADD CONSTRAINT "Story_previousStoryId_fkey" FOREIGN KEY ("previousStoryId") REFERENCES "Story"("id") ON DELETE SET NULL ON UPDATE CASCADE;
