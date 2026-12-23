-- Phone page review 15: an officer's note with an application decision, and officers' push for new applications (off until turned on).
ALTER TABLE "Application" ADD COLUMN "reviewNote" TEXT;
ALTER TABLE "MobileDevice" ADD COLUMN "newApplications" BOOLEAN NOT NULL DEFAULT false;
