-- Trash Pull 1.1: anonymous play counts per UTC day and event.
CREATE TABLE "TrashPullPlayCount" (
    "day" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TrashPullPlayCount_pkey" PRIMARY KEY ("day","event")
);
