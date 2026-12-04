-- (9.5.12) An unsigned companion's PvP and milestones are kept under a hidden stand-in member per device and server (src/services/device-member.ts).
ALTER TYPE "MembershipStatus" ADD VALUE IF NOT EXISTS 'REPORTED';
