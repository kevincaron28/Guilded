// PROTOTYPE, NEVER MERGE: three directions for the Vanguard set, chosen by the picture script (localStorage "proto.look").
import type { HeroId } from "../play/engine";
export type ProtoLook = "ember" | "storm" | "dawn";
export const PROTO: ProtoLook = ((typeof localStorage !== "undefined" && localStorage.getItem("proto.look")) || "ember").replace(/"/g, "") as ProtoLook;
const ART: Record<ProtoLook, Partial<Record<HeroId, number>>> = {
  ember: { mage: require("../../assets/game/vanguard/ember-mage.webp"), warrior: require("../../assets/game/vanguard/ember-warrior.webp"), hunter: require("../../assets/game/vanguard/ember-hunter.webp") },
  storm: { mage: require("../../assets/game/vanguard/storm-mage.webp"), warrior: require("../../assets/game/vanguard/storm-warrior.webp"), hunter: require("../../assets/game/vanguard/storm-hunter.webp") },
  dawn: { mage: require("../../assets/game/vanguard/dawn-mage.webp"), warrior: require("../../assets/game/vanguard/dawn-warrior.webp"), hunter: require("../../assets/game/vanguard/dawn-hunter.webp") },
};
const FRAME: Record<ProtoLook, number> = { ember: require("../../assets/game/vanguard/frame-ember.webp"), storm: require("../../assets/game/vanguard/frame-storm.webp"), dawn: require("../../assets/game/vanguard/frame-dawn.webp") };
export const protoArt = (id: HeroId): number | undefined => ART[PROTO][id];
const WIDE: Record<ProtoLook, number> = { ember: require("../../assets/game/vanguard/wide-ember.webp"), storm: require("../../assets/game/vanguard/wide-storm.webp"), dawn: require("../../assets/game/vanguard/wide-dawn.webp") };
export const protoWide = (): number => WIDE[PROTO];
export const protoFrame = (): number => FRAME[PROTO];
export const PROTO_NAME: Record<ProtoLook, { color: string; back: string }> = { ember: { color: "#ffb35a", back: "rgba(40,8,6,0.88)" }, storm: { color: "#9fe6ff", back: "rgba(8,16,40,0.88)" }, dawn: { color: "#ffe28a", back: "rgba(16,28,70,0.88)" } };
