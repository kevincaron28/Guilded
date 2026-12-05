-- Phone app: this phone has the separate Android channel for calls for help. False for older apps, which keep the "raids" channel.
ALTER TABLE "MobileDevice" ADD COLUMN "helpChannel" BOOLEAN NOT NULL DEFAULT false;
