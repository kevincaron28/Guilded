// Around the whole app: see CalmMotion.native.tsx. On the web reanimated leaves out the entering animations itself.
import type { ReactNode } from "react";

export const CalmMotion = ({ children }: { children: ReactNode }): ReactNode => children;
