-- Phone page review 9: a push when an item on my wishlist drops in a raid (on by default, the phone has a switch).
ALTER TABLE "MobileDevice" ADD COLUMN "wishlistDrops" BOOLEAN NOT NULL DEFAULT true;
