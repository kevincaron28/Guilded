-- Phone raid alerts (4 December 2026): per-phone switches for the new-raid push and the day-before "not answered" push,
-- and one claim row per raid and phone so a member is never nudged twice for the same raid (automatic or officer).
-- Additive: both switches default to on, so phones that already have push on keep working without sending anything new.
ALTER TABLE "MobileDevice" ADD COLUMN "newRaids" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "MobileDevice" ADD COLUMN "raidNudges" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "MobileRaidNudge" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "raidId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MobileRaidNudge_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MobileRaidNudge_deviceId_raidId_key" ON "MobileRaidNudge"("deviceId", "raidId");
CREATE INDEX "MobileRaidNudge_raidId_idx" ON "MobileRaidNudge"("raidId");
ALTER TABLE "MobileRaidNudge" ADD CONSTRAINT "MobileRaidNudge_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "MobileDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MobileRaidNudge" ADD CONSTRAINT "MobileRaidNudge_raidId_fkey" FOREIGN KEY ("raidId") REFERENCES "Raid"("id") ON DELETE CASCADE ON UPDATE CASCADE;
