-- Phone page review 11: a push when an officer approves, gives or refuses my bank request (on by default, the phone has a switch).
ALTER TABLE "MobileDevice" ADD COLUMN "bankUpdates" BOOLEAN NOT NULL DEFAULT true;
