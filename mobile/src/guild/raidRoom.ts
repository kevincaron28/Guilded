import { createContext } from "react";
import type { RaidRoleName } from "../signups";

/**
 * What a raid card knows that its answer buttons show (page review 2, 22 Dec 2026): seats left per role (null: no cap or not known
 * yet), and the role my answer starts on before I pick one. Provided by RaidPost, read by RaidAnswer.
 */
export interface RaidRoom { room: (role: RaidRoleName) => number | null; suggested: { role: RaidRoleName; from: "main" | "answers"; name?: string } | null }
export const RaidRoomContext = createContext<RaidRoom>({ room: () => null, suggested: null });
