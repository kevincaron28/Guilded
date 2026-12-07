-- Linked sign-ins (docs/LINKED_SIGN_INS.md): verified emails and one-time email links. Additive only.
CREATE TABLE "WebEmailLogin" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    CONSTRAINT "WebEmailLogin_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WebEmailLogin_email_key" ON "WebEmailLogin"("email");
CREATE INDEX "WebEmailLogin_accountId_idx" ON "WebEmailLogin"("accountId");
ALTER TABLE "WebEmailLogin" ADD CONSTRAINT "WebEmailLogin_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "WebAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "WebEmailToken" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "accountId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WebEmailToken_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WebEmailToken_tokenHash_key" ON "WebEmailToken"("tokenHash");
CREATE INDEX "WebEmailToken_email_createdAt_idx" ON "WebEmailToken"("email", "createdAt");
CREATE INDEX "WebEmailToken_expiresAt_idx" ON "WebEmailToken"("expiresAt");
