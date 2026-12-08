CREATE TABLE "MemberAbsence" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MemberAbsence_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "MemberAbsence_guildId_endsOn_idx" ON "MemberAbsence"("guildId", "endsOn");
CREATE INDEX "MemberAbsence_memberId_idx" ON "MemberAbsence"("memberId");
ALTER TABLE "MemberAbsence" ADD CONSTRAINT "MemberAbsence_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
