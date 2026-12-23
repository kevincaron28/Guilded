-- Phone page review 5 (22 Dec 2026): a push when my craft request is claimed or done, behind its own switch (on by default).
ALTER TABLE "MobileDevice" ADD COLUMN "craftUpdates" BOOLEAN NOT NULL DEFAULT true;
