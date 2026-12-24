// Class and quality colours as text on the game's dark panels: the MMO's own blue (shaman, rare) is too dark to read there.
export const readable = (color: string): string => (color === "#0070dd" ? "#4a9eff" : color);
