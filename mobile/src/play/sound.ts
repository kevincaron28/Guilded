// Sounds and haptics of the run. Short effects play from small pools of expo-audio players so a burst of hits never cuts
// itself off; the ambient loop runs under the fight. Silent mode on the phone silences them (playsInSilentMode: false), and
// the pause menu has its own switch. Haptics: light on a hit taken, success on a level-up, heavy when the boss arrives.
import { Platform } from "react-native";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const FILES: Record<string, number> = {
  hit: require("../../assets/play/sfx/hit.wav"), kill: require("../../assets/play/sfx/kill.wav"), hurt: require("../../assets/play/sfx/hurt.wav"),
  shard0: require("../../assets/play/sfx/shard0.wav"), shard1: require("../../assets/play/sfx/shard1.wav"), shard2: require("../../assets/play/sfx/shard2.wav"),
  levelup: require("../../assets/play/sfx/levelup.wav"), pick: require("../../assets/play/sfx/pick.wav"), tap: require("../../assets/play/sfx/tap.wav"),
  whoosh: require("../../assets/play/sfx/whoosh.wav"), horn: require("../../assets/play/sfx/horn.wav"), chest: require("../../assets/play/sfx/chest.wav"),
  victory: require("../../assets/play/sfx/victory.wav"), defeat: require("../../assets/play/sfx/defeat.wav"), beep: require("../../assets/play/sfx/beep.wav"),
  go: require("../../assets/play/sfx/go.wav"), ambient: require("../../assets/play/sfx/ambient.wav")
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** Cue names the game uses that map to another file or to a haptic only. */
const ALIAS: Record<string, string> = { elite: "chest", bossdown: "victory", heal: "pick" };
const VOLUME: Record<string, number> = { hit: 0.35, kill: 0.45, shard0: 0.3, shard1: 0.3, shard2: 0.3, tap: 0.6, whoosh: 0.5, ambient: 0.45, hurt: 0.8 };
const POOL: Record<string, number> = { hit: 3, kill: 3, shard0: 2, shard1: 2, shard2: 2 };

export class Sound {
  private pools = new Map<string, { players: AudioPlayer[]; next: number }>();
  private ambient: AudioPlayer | null = null;
  on = true;
  private ready = false;

  async start(on: boolean): Promise<void> {
    this.on = on;
    try {
      await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers", shouldPlayInBackground: false });
    } catch { /* the defaults are fine */ }
    try {
      for (const [name, file] of Object.entries(FILES)) {
        if (name === "ambient") continue;
        const players: AudioPlayer[] = [];
        for (let i = 0; i < (POOL[name] ?? 1); i++) { const p = createAudioPlayer(file); p.volume = VOLUME[name] ?? 0.8; players.push(p); }
        this.pools.set(name, { players, next: 0 });
      }
      this.ambient = createAudioPlayer(FILES.ambient!);
      this.ambient.loop = true;
      this.ambient.volume = VOLUME.ambient!;
      this.ready = true;
    } catch { this.ready = false; }
  }

  setOn(on: boolean): void {
    this.on = on;
    if (!on) this.ambient?.pause(); else this.music(true);
  }

  music(play: boolean): void {
    if (!this.ready || !this.ambient) return;
    try { if (play && this.on) this.ambient.play(); else this.ambient.pause(); } catch { /* no sound */ }
  }

  play(cue: string): void {
    this.haptic(cue);
    if (!this.on || !this.ready) return;
    const pool = this.pools.get(ALIAS[cue] ?? cue);
    if (!pool) return;
    const player = pool.players[pool.next]!;
    pool.next = (pool.next + 1) % pool.players.length;
    try { void player.seekTo(0); player.play(); } catch { /* a busy audio device skips one */ }
  }

  private haptic(cue: string): void {
    if (Platform.OS === "web") return;
    try {
      if (cue === "hurt") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      else if (cue === "levelup" || cue === "elite") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      else if (cue === "horn" || cue === "bossdown") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      else if (cue === "pick" || cue === "tap") void Haptics.selectionAsync();
    } catch { /* no haptics on this phone */ }
  }

  stop(): void {
    for (const pool of this.pools.values()) for (const p of pool.players) { try { p.remove(); } catch { /* gone */ } }
    try { this.ambient?.remove(); } catch { /* gone */ }
    this.pools.clear(); this.ambient = null; this.ready = false;
  }
}
