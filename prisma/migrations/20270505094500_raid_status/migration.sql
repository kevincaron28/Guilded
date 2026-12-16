-- (16 Dec 2026, Guilded 10.1) Raid plans as members' Discord status: the officers' server-wide switch (on by default, rule 5).
ALTER TABLE "GuildSettings" ADD COLUMN "raidStatusEnabled" BOOLEAN NOT NULL DEFAULT true;
