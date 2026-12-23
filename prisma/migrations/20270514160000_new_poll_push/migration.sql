-- Phone page review 13: a push when a new guild poll is posted (on by default, the phone has a switch).
ALTER TABLE "MobileDevice" ADD COLUMN "newPolls" BOOLEAN NOT NULL DEFAULT true;
