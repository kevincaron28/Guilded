import { errorText } from "../errors";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Switch, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import { ApiError, GuildedClient } from "../api";
import {
  HEAT_COLS, HEAT_ROWS, attackersLine, gankAttackers, classColor, continentTabs, heatLevel, onPicture, sampleGuildMap, timeAgo, zoneLabels,
  type GuildMap, type HelpPin, type MapContinent, type MapMate
} from "../guildMap";
import { MAP_CONTINENTS } from "../mapGeo";
import { freshOnly, myPlace, nearCount, nearFirst, topAttackers } from "../mapView";
import { classLabel, type Lang } from "../i18n";
import { clearSession, type Session } from "../storage";
import { Card, EmptyState, RetryCard, Row, SegmentedTabs, colors as theme, useOnPull } from "../ui";
import { common } from "../ui/common";

// Track M items 3 and 4: guildmate dots, the last-seen heat map and help pins on the continent map.
// Owner decision (7 December 2026, "Real game map (like the website)"): Kalimdor and the Eastern Kingdoms are drawn on the
// same in-game map pictures as the website PvP map (site/images/pvp-map/*-game.webp, docs/plans/PVP_ZONE_MAP_2026-11-14.md),
// and every dot is placed through its zone's rectangle read from the game client, so it lands where the in-game world map
// shows it. Zone names are our own text over the picture. A map with no picture keeps the plain grid.

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const PICTURES: Record<"kalimdor" | "eastern", number> = {
  kalimdor: require("../../assets/map/kalimdor.webp") as number,
  eastern: require("../../assets/map/eastern.webp") as number
};
/* eslint-enable @typescript-eslint/no-require-imports */
/** How far a tap on the map zooms in. */
const ZOOM = 2.5;

const colors = { ...theme, grid: "#20231e" };
const words = {
  title: { en: "Guild map", fr: "Carte de la guilde" },
  intro: { en: "Where guildmates were last seen outdoors, and where the guild plays. Only signed-in members of this guild see it; it is never public. Positions arrive when a companion uploads, so they are last seen, not live.", fr: "Où les membres ont été vus dehors pour la dernière fois, et où joue la guilde. Seuls les membres connectés de cette guilde la voient ; elle n'est jamais publique. Les positions arrivent quand un compagnon envoie ses données : ce sont des dernières positions, pas du direct." },
  off: { en: "Officers turned the guild map off for this server.", fr: "Les officiers ont désactivé la carte de la guilde sur ce serveur." },
  empty: { en: "No positions yet. They appear after guildmates play outdoors and their companion uploads.", fr: "Aucune position pour l'instant. Elles apparaissent quand des membres jouent dehors et que leur compagnon envoie ses données." },
  heat: { en: "Heat: where the guild was seen in the last", fr: "Chaleur : où la guilde a été vue ces" },
  days: { en: "days", fr: "derniers jours" },
  mates: { en: "Last seen", fr: "Dernières positions" },
  calls: { en: "Calls for help", fr: "Appels à l'aide" },
  noCalls: { en: "No call for help in the last few hours.", fr: "Aucun appel à l'aide ces dernières heures." },
  active: { en: "NOW", fr: "EN COURS" },
  cleared: { en: "all clear", fr: "terminé" },
  attackers: { en: "Attackers", fr: "Attaquants" },
  you: { en: "you", fr: "toi" },
  share: { en: "Share my position with the guild", fr: "Partager ma position avec la guilde" },
  shareOn: { en: "On by default. Turning it off deletes every position of yours stored by Guilded, and new ones are not kept.", fr: "Activé par défaut. Le couper efface toutes tes positions gardées par Guilded, et les nouvelles ne sont pas conservées." },
  shareOff: { en: "Off: Guilded keeps none of your positions, and guildmates do not see you here.", fr: "Désactivé : Guilded ne garde aucune de tes positions, et les membres ne te voient pas ici." },
  confirmTitle: { en: "Stop sharing?", fr: "Arrêter le partage ?" },
  confirmBody: { en: "Your stored positions are deleted now. Your calls for help stay, without their map position.", fr: "Tes positions gardées sont effacées maintenant. Tes appels à l'aide restent, sans leur position sur la carte." },
  confirmYes: { en: "Stop and delete", fr: "Arrêter et effacer" },
  cancel: { en: "Cancel", fr: "Annuler" },
  noPlace: { en: "not on a map", fr: "hors carte" },
  failed: { en: "The guild map is unavailable right now.", fr: "La carte de la guilde est indisponible pour le moment." },
  sample: { en: "Sample map with made-up guildmates. Sign in to see your guild.", fr: "Carte d'exemple avec des membres inventés. Connecte-toi pour voir ta guilde." },
  zoomIn: { en: "Tap the map to zoom in there.", fr: "Touche la carte pour zoomer à cet endroit." },
  zoomOut: { en: "Tap the map again to zoom out.", fr: "Touche encore la carte pour dézoomer." },
  gankLog: { en: "Gank log (last 7 days)", fr: "Journal des embuscades (7 derniers jours)" },
  noName: { en: "no name seen", fr: "aucun nom vu" },
  diedTo: { en: "Died to", fr: "Tué par" },
  enemies: { en: "Enemy list", fr: "Liste d'ennemis" },
  // Page review 10: "I'm coming" on a call for help.
  coming: { en: "I'm coming", fr: "J'arrive" }, comingSent: { en: "They know you're coming", fr: "Prévenu que tu arrives" },
  comingFailed: { en: "That did not reach them.", fr: "Ça ne les a pas joints." },
  // Page review 10 (22 Dec 2026).
  short: { en: "Last seen positions, members of this guild only.", fr: "Dernières positions, membres de cette guilde seulement." },
  sharingOn: { en: "You share your position", fr: "Tu partages ta position" }, sharingOff: { en: "You don't share your position", fr: "Tu ne partages pas ta position" },
  lastHour: { en: "Last hour only", fr: "Dernière heure" }, hideHeat: { en: "Hide heat", fr: "Masquer la chaleur" },
  near: { en: "{n} guildmates in {zone}", fr: "{n} membres à {zone}" }, near1: { en: "1 guildmate in {zone}", fr: "1 membre à {zone}" },
  topGankers: { en: "Most active attackers", fr: "Attaquants les plus actifs" },
  ganked: { en: "ganked {n} guildmates ({t} times)", fr: "a attaqué {n} membres ({t} fois)" }, ganked1: { en: "ganked 1 guildmate ({t} times)", fr: "a attaqué 1 membre ({t} fois)" },
  enemiesHelp: { en: "Kept by officers. Suggest a name in Discord with /bg enemy.", fr: "Tenue par les officiers. Suggère un nom sur Discord avec /bg enemy." }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

/** The map tab. `session` null shows the sample map and a switch that changes nothing. `reloadKey`: a tapped help push, so reload. */
export function MapScreen({ lang, session, reloadKey = 0 }: { lang: Lang; session: Session | null; reloadKey?: number }) {
  const [map, setMap] = useState<GuildMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [continent, setContinent] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [width, setWidth] = useState(0);
  // Calls answered with "I'm coming" on this visit (the server keeps it to one push per call anyway).
  const [coming, setComing] = useState<Set<string>>(new Set());
  const comingBusy = useRef(false);
  const sayComing = async (pin: HelpPin) => {
    if (!pin.id || comingBusy.current || coming.has(pin.id)) return;
    comingBusy.current = true; setError(null);
    try {
      if (session) await new GuildedClient(session.apiOrigin, session.companionCredential).helpComing(session.guildDiscordId, pin.id);
      setComing((now) => new Set(now).add(pin.id!));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) await clearSession();
      setError(errorText(e, lang, w("comingFailed", lang)));
    } finally { comingBusy.current = false; }
  };
  // Page review 10: the long privacy text behind ⓘ, and two map filters.
  const [about, setAbout] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [noHeat, setNoHeat] = useState(false);
  const now = Date.now();

  // The newest request wins: a slow older answer never replaces a newer map.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latest.current;
    setError(null);
    if (!session) { setMap(sampleGuildMap()); return; }
    try {
      const data = await new GuildedClient(session.apiOrigin, session.companionCredential).guildMap(session.guildDiscordId);
      if (request === latest.current) setMap(data);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) await clearSession();
      if (request === latest.current) setError(errorText(e, lang, w("failed", lang)));
    }
  }, [session, lang]);
  useEffect(() => { void load(); return () => { latest.current++; }; }, [load, attempt, reloadKey]);
  useOnPull(load);

  const tabs = useMemo(() => map ? continentTabs(map, lang) : [], [map, lang]);
  const shown = continent !== null && tabs.some((tab) => tab.id === continent) ? continent : tabs[0]?.id ?? null;
  const heat = noHeat ? null : map?.continents.find((c) => c.id === shown) ?? null;
  const shownMates = map ? (fresh ? freshOnly(map.mates, now) : map.mates) : [];
  const dots = shownMates.filter((m) => m.continentId === shown && m.cx !== null && m.cy !== null);
  const pins = map?.calls.filter((c) => c.continentId === shown && c.cx !== null && c.cy !== null) ?? [];

  const changeSharing = (share: boolean) => {
    if (!map) return;
    if (!session) { setMap({ ...map, sharing: share }); return; }
    const run = () => {
      setSaving(true);
      new GuildedClient(session.apiOrigin, session.companionCredential).setMapSharing(session.guildDiscordId, share)
        .then((next) => setMap(next))
        .catch((e: unknown) => setError(errorText(e, lang, w("failed", lang))))
        .finally(() => setSaving(false));
    };
    if (share) { run(); return; }
    Alert.alert(w("confirmTitle", lang), w("confirmBody", lang), [
      { text: w("cancel", lang), style: "cancel" },
      { text: w("confirmYes", lang), style: "destructive", onPress: run }
    ]);
  };

  if (error && !map) return <RetryCard lang={lang} message={error} onRetry={() => setAttempt((n) => n + 1)} />;
  if (!map) return <ActivityIndicator color={colors.gold} style={{ marginTop: 24 }} />;

  const pickedMate = map.mates.find((m) => key(m) === picked);
  const pickedPin = map.calls.find((c) => pinKey(c) === picked);

  // UX audit 6 Dec: a call for help happening now is the reason to open the map, so it comes first (a tapped help push lands here).
  const callsCard = <Card>
    <Text style={styles.subheading}>{w("calls", lang)}</Text>
    {map.calls.length ? map.calls.map((pin) => <Row key={pinKey(pin)}
      {...(pin.continentId !== null && pin.cx !== null ? { onPress: () => { setContinent(pin.continentId); setPicked(pinKey(pin)); } } : {})}
      name={`${pin.name}${pin.mine ? ` (${w("you", lang)})` : ""} · ${[pin.zone, pin.subzone].filter(Boolean).join(", ")}`}
      sub={pin.attackers.length ? `${w("attackers", lang)}: ${attackersLine(pin)}` : null}
      trailing={pin.active && !pin.mine && pin.id ? <Pressable onPress={() => void sayComing(pin)} disabled={coming.has(pin.id)} accessibilityRole="button" accessibilityLabel={`${w("coming", lang)}, ${pin.name}`}
        style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: coming.has(pin.id) ? colors.line : colors.gold }}>
        <Text style={coming.has(pin.id) ? styles.muted : styles.badge}>{coming.has(pin.id) ? `✓ ${w("comingSent", lang)}` : `🏃 ${w("coming", lang)}`}</Text>
      </Pressable> : <Text style={pin.active ? styles.badge : styles.muted}>{pin.active ? w("active", lang) : `${timeAgo(pin.calledAt, now, lang)}${pin.cleared ? ` · ${w("cleared", lang)}` : ""}`}</Text>} />)
      : <EmptyState message={w("noCalls", lang)} />}
  </Card>;
  const callNow = map.calls.some((pin) => pin.active);
  // Page review 10: guildmates near me first, the gank log's worst attackers on top.
  const place = myPlace(map.mates);
  const listed = nearFirst(shownMates, place);
  const nearby = nearCount(shownMates, place);
  const gankers = topAttackers(map.gankLog).filter((row) => row.victims > 1 || row.times > 1);
  return <View style={{ gap: 12 }}>
    {map.enabled && callNow ? callsCard : null}
    {/* Page review 10: one line under the title, the long text behind ⓘ, and the sharing switch up here with its state in words. */}
    <Card>
      <Text style={styles.heading}>{w("title", lang)}</Text>
      <Pressable onPress={() => setAbout(!about)} accessibilityRole="button" accessibilityState={{ expanded: about }}>
        <Text style={styles.muted}>{session ? w("short", lang) : w("sample", lang)} <Text style={{ color: colors.gold }}>{about ? "▴" : "ⓘ"}</Text></Text>
      </Pressable>
      {about ? <Text style={styles.muted}>{w("intro", lang)} {map.sharing ? w("shareOn", lang) : w("shareOff", lang)}</Text> : null}
      <View style={[styles.row, { marginTop: 8 }]}>
        <Text style={[styles.text, { flex: 1 }]}>{map.sharing ? w("sharingOn", lang) : w("sharingOff", lang)}</Text>
        <Switch accessibilityLabel={w("share", lang)} value={map.sharing} disabled={saving} onValueChange={changeSharing} trackColor={{ true: colors.green, false: colors.line }} thumbColor={colors.text} />
      </View>
      {error ? <Text style={[styles.muted, { color: colors.red }]}>{error}</Text> : null}
    </Card>
    {!map.enabled ? <EmptyState boxed message={w("off", lang)} /> : <>
      {tabs.length > 1 && shown !== null ? <SegmentedTabs options={tabs.map((tab) => ({ value: tab.id, label: tab.name }))} value={shown} onChange={(id) => { setContinent(id); setPicked(null); }} /> : null}
      {shown !== null ? <View style={common.chips}>
        {([[fresh, "lastHour", () => setFresh(!fresh)], [noHeat, "hideHeat", () => setNoHeat(!noHeat)]] as const).map(([on, label, toggle]) => <Pressable key={label} onPress={toggle}
          accessibilityRole="button" accessibilityState={{ selected: on }} style={[common.chip, on && common.chipOn]}>
          <Text style={[common.chipText, on && common.chipTextOn]}>{w(label, lang)}</Text>
        </Pressable>)}
      </View> : null}
      {shown === null ? <EmptyState art="runs" boxed message={w("empty", lang)} /> : <Card>
        {tabs.length === 1 ? <Text style={styles.subheading}>{tabs[0]!.name}</Text> : null}
        <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
          {shown !== null && MAP_CONTINENTS[shown]
            ? <PictureMap continentId={shown} width={width} heat={heat} dots={dots} pins={pins} picked={picked} onPick={setPicked} lang={lang} />
            : <GridMap width={width} heat={heat} dots={dots} pins={pins} picked={picked} onPick={setPicked} lang={lang} />}
        </View>
        {pickedMate ? <Text style={styles.picked}>{mateLine(pickedMate, lang, now)}</Text> : null}
        {pickedPin ? <Text style={styles.picked}>{pinLine(pickedPin, lang, now)}</Text> : null}
        {noHeat ? null : <Text style={styles.small}>{w("heat", lang)} {map.days} {w("days", lang)}.</Text>}
      </Card>}

      {callNow ? null : callsCard}

      {map.gankLog.length ? <Card>
        <Text style={styles.subheading}>{w("gankLog", lang)}</Text>
        {gankers.length ? <>
          <Text style={styles.small}>{w("topGankers", lang)}</Text>
          {gankers.map((row) => <Row key={`top-${row.name}`} name={`${row.listed ? "🎯 " : ""}${row.name}`}
            sub={(row.victims === 1 ? w("ganked1", lang) : w("ganked", lang).replace("{n}", String(row.victims))).replace("{t}", String(row.times))} />)}
          <Text style={styles.small}>{w("gankLog", lang)}</Text>
        </> : null}
        {map.gankLog.map((line) => <Row key={`${line.kind}-${line.character}-${line.calledAt}`} name={`${line.character} · ${line.zone}`}
          sub={`${w(line.kind === "death" ? "diedTo" : "attackers", lang)}: ${gankAttackers(line, w("noName", lang))}`}
          trailing={<Text style={styles.muted}>{`${timeAgo(line.calledAt, now, lang)}${line.cleared ? ` · ${w("cleared", lang)}` : ""}`}</Text>} />)}
      </Card> : null}

      {map.enemies.length ? <Card>
        <Text style={styles.subheading}>{w("enemies", lang)}</Text>
        {map.enemies.slice(0, 50).map((enemy) => <Row key={enemy.name} name={`🎯 ${enemy.name}`} sub={enemy.note} />)}
        <Text style={styles.small}>{w("enemiesHelp", lang)}</Text>
      </Card> : null}

      <Card>
        <Text style={styles.subheading}>{w("mates", lang)}</Text>
        {place && nearby > 0 ? <Text style={[styles.text, { color: colors.green }]}>{(nearby === 1 ? w("near1", lang) : w("near", lang).replace("{n}", String(nearby))).replace("{zone}", place.zone)}</Text> : null}
        {listed.length ? listed.slice(0, 60).map((mate) => <Row key={key(mate)} onPress={() => { if (mate.continentId !== null) { setContinent(mate.continentId); setPicked(key(mate)); } }}
          leading={<View style={[styles.swatch, { backgroundColor: classColor(mate.className) }]} />}
          name={`${mate.name}${mate.mine ? ` (${w("you", lang)})` : ""}${mate.level ? ` · ${mate.level}` : ""}${mate.className ? ` ${classLabel(mate.className, lang)}` : ""}`}
          sub={`${mate.zone}${mate.continentId === null ? ` · ${w("noPlace", lang)}` : ""}`}
          trailing={<Text style={styles.muted}>{timeAgo(mate.seenAt, now, lang)}</Text>} />)
          : <EmptyState message={w("empty", lang)} />}
      </Card>
    </>}

  </View>;
}

interface CanvasProps { width: number; heat: MapContinent | null; dots: MapMate[]; pins: HelpPin[]; picked: string | null; onPick: (key: string) => void; lang: Lang }

/** A continent on its in-game map picture (2:3 portrait). A tap zooms in around that spot; a second tap zooms out. */
function PictureMap({ continentId, width, heat, dots, pins, picked, onPick, lang }: CanvasProps & { continentId: number }) {
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => { setZoom(null); }, [continentId]);
  const geo = MAP_CONTINENTS[continentId]!;
  const height = Math.round(width * 1.5);
  const scale = zoom ? ZOOM : 1;
  const innerW = width * scale, innerH = height * scale;
  // Keep the zoomed picture filling the frame: the tapped spot goes to the middle where it can.
  const left = zoom ? Math.min(0, Math.max(width - innerW, width / 2 - zoom.x * innerW)) : 0;
  const top = zoom ? Math.min(0, Math.max(height - innerH, height / 2 - zoom.y * innerH)) : 0;
  const tap = (e: GestureResponderEvent) => {
    if (zoom) { setZoom(null); return; }
    setZoom({ x: e.nativeEvent.locationX / width, y: e.nativeEvent.locationY / height });
  };
  const labels = useMemo(() => zoneLabels(continentId, lang), [continentId, lang]);
  // A zone where the guild was seen gets a brighter name (the server names zones in the uploader's game language).
  const busy = new Set<string | number>([...(heat?.zones.map((z) => z.zone) ?? []), ...dots.map((m) => m.mapId)]);
  const [vx, vy, vw, vh] = geo.view;
  const point = (cx: number, cy: number) => onPicture(continentId, cx, cy);
  if (width <= 0) return <View style={[styles.canvas, { height: 300 }]} />;
  return <View style={[styles.canvas, styles.pictureCanvas, { height }]}
    accessibilityLabel={`${dots.length} ${w("mates", lang)}, ${pins.length} ${w("calls", lang)}`}>
    <Pressable onPress={tap} style={{ position: "absolute", left, top, width: innerW, height: innerH }}>
      <Image source={PICTURES[geo.key]} style={{ position: "absolute", left: 0, top: 0, width: innerW, height: innerH }} resizeMode="stretch" />
      {heat?.cells.map(([col, row, count]) => {
        // Heat cells are a 24 x 16 grid over the whole continent map; the picture shows part of it.
        const x0 = (col / HEAT_COLS - vx) / vw, y0 = (row / HEAT_ROWS - vy) / vh;
        // A soft round glow per cell, so the terrain under it stays readable.
        const cw = innerW / (HEAT_COLS * vw), ch = innerH / (HEAT_ROWS * vh), d = Math.max(cw, ch) * 1.3;
        return <View key={`c${col}-${row}`} pointerEvents="none" style={{
          position: "absolute", left: x0 * innerW + cw / 2 - d / 2, top: y0 * innerH + ch / 2 - d / 2, width: d, height: d, borderRadius: d / 2,
          backgroundColor: colors.gold, opacity: 0.1 + 0.3 * heatLevel(count, heat.max)
        }} />;
      })}
      {labels.map((label) => {
        // Our own zone names, sized to fit the zone (two lines when that reads better); a city only when zoomed in; a zone too small for its name stays unlabelled.
        if (label.city && !zoom) return null;
        const fit = mapLabelFit(label.name, label.pw * innerW, zoom ? 15 : 11);
        if (!fit) return null;
        return <Text key={label.id} pointerEvents="none" numberOfLines={fit.lines.length} style={[styles.mapLabel, (busy.has(label.name) || busy.has(label.id)) && styles.mapLabelBusy, label.city && styles.mapLabelCity, {
          fontSize: fit.size, lineHeight: fit.size * 1.15, width: fit.width, left: label.px * innerW - fit.width / 2, top: label.py * innerH - fit.size * 0.6 * fit.lines.length
        }]}>{fit.lines.join("\n")}</Text>;
      })}
      {dots.map((mate) => { const p = point(mate.cx!, mate.cy!); return p ? <Pressable key={key(mate)} onPress={() => onPick(key(mate))} hitSlop={16} accessibilityLabel={`${mate.name}, ${mate.zone}`}
        style={[styles.dot, { left: p.px * innerW - 6, top: p.py * innerH - 6, backgroundColor: classColor(mate.className) }, mate.mine && styles.dotMine, picked === key(mate) && styles.dotPicked]} /> : null; })}
      {pins.map((pin) => { const p = point(pin.cx!, pin.cy!); return p ? <Pressable key={pinKey(pin)} onPress={() => onPick(pinKey(pin))} hitSlop={16} accessibilityLabel={`${w("calls", lang)}: ${pin.name}, ${pin.zone}`}
        style={[styles.pin, { left: p.px * innerW - 9, top: p.py * innerH - 9 }, !pin.active && styles.pinOld]}>
        <Text style={styles.pinText}>!</Text>
      </Pressable> : null; })}
    </Pressable>
    <Text pointerEvents="none" style={styles.zoomHint}>{zoom ? w("zoomOut", lang) : w("zoomIn", lang)}</Text>
  </View>;
}

/** A zone name's font size and lines to fit a zone this many pixels wide, or null when even the smallest size does not fit. */
export function mapLabelFit(name: string, boxWidth: number, maxSize: number): { lines: string[]; size: number; width: number } | null {
  const CHAR = 0.56, MIN = 8;
  const sizeFor = (lines: string[]) => Math.min(maxSize, (boxWidth * 0.95) / (Math.max(...lines.map((l) => l.length)) * CHAR));
  let lines = [name], size = sizeFor(lines);
  if (size < 10 && name.includes(" ")) {
    const words = name.split(" ");
    let best = lines;
    for (let i = 1; i < words.length; i++) {
      const two = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
      if (Math.max(...two.map((l) => l.length)) < Math.max(...best.map((l) => l.length))) best = two;
    }
    if (sizeFor(best) > size) { lines = best; size = sizeFor(best); }
  }
  return size < MIN ? null : { lines, size, width: Math.max(...lines.map((l) => l.length)) * CHAR * size + 6 };
}

/** A continent without a picture (an unknown map id): the plain grid, with zone names where the guild has been. */
function GridMap({ width, heat, dots, pins, picked, onPick, lang }: CanvasProps) {
  const height = Math.round(width * HEAT_ROWS / HEAT_COLS);
  return <View style={[styles.canvas, { height: height || 200 }]} accessibilityLabel={`${heat?.name ?? ""}: ${dots.length} ${w("mates", lang)}, ${pins.length} ${w("calls", lang)}`}>
    {width > 0 ? <>
      {Array.from({ length: HEAT_COLS / 4 - 1 }, (_, i) => <View key={`v${i}`} style={[styles.gridLine, { left: (i + 1) * width / 6, top: 0, bottom: 0, width: 1 }]} />)}
      {Array.from({ length: HEAT_ROWS / 4 - 1 }, (_, i) => <View key={`h${i}`} style={[styles.gridLine, { top: (i + 1) * height / 4, left: 0, right: 0, height: 1 }]} />)}
      {heat?.cells.map(([col, row, count]) => <View key={`c${col}-${row}`} pointerEvents="none" style={{
        position: "absolute", left: col * width / HEAT_COLS, top: row * height / HEAT_ROWS, width: width / HEAT_COLS + 0.5, height: height / HEAT_ROWS + 0.5,
        backgroundColor: colors.gold, opacity: 0.12 + 0.55 * heatLevel(count, heat.max)
      }} />)}
      {heat?.zones.slice(0, 14).map((zone) => <Text key={zone.zone} pointerEvents="none" numberOfLines={1} style={[styles.zoneLabel, {
        left: Math.max(0, Math.min(width - 96, zone.cx * width - 48)), top: Math.max(0, Math.min(height - 16, zone.cy * height + 6))
      }]}>{zone.zone}</Text>)}
      {dots.map((mate) => <Pressable key={key(mate)} onPress={() => onPick(key(mate))} hitSlop={16} accessibilityLabel={`${mate.name}, ${mate.zone}`}
        style={[styles.dot, { left: mate.cx! * width - 6, top: mate.cy! * height - 6, backgroundColor: classColor(mate.className) }, mate.mine && styles.dotMine, picked === key(mate) && styles.dotPicked]} />)}
      {pins.map((pin) => <Pressable key={pinKey(pin)} onPress={() => onPick(pinKey(pin))} hitSlop={16} accessibilityLabel={`${w("calls", lang)}: ${pin.name}, ${pin.zone}`}
        style={[styles.pin, { left: pin.cx! * width - 9, top: pin.cy! * height - 9 }, !pin.active && styles.pinOld]}>
        <Text style={styles.pinText}>!</Text>
      </Pressable>)}
    </> : null}
  </View>;
}

const key = (mate: MapMate) => `m:${mate.character}`;
const pinKey = (pin: HelpPin) => `p:${pin.character}:${pin.calledAt}`;
function mateLine(mate: MapMate, lang: Lang, now: number): string {
  return `${mate.name}${mate.level ? ` (${mate.level})` : ""} · ${mate.zone} · ${timeAgo(mate.seenAt, now, lang)}`;
}
function pinLine(pin: HelpPin, lang: Lang, now: number): string {
  const who = pin.attackers.length ? ` · ${w("attackers", lang)}: ${attackersLine(pin)}` : "";
  return `${pin.name} · ${pin.zone} · ${pin.active ? w("active", lang) : timeAgo(pin.calledAt, now, lang)}${who}`;
}

const styles = StyleSheet.create({
  heading: { color: colors.text, fontSize: 18, fontWeight: "700" },
  subheading: { color: colors.gold, fontSize: 14, fontWeight: "700" },
  text: { color: colors.text, fontSize: 14 },
  muted: { color: colors.muted, fontSize: 13 },
  small: { color: colors.muted, fontSize: 12 },
  canvas: { width: "100%", backgroundColor: "#0f110e", borderColor: colors.line, borderWidth: 1, borderRadius: 6, overflow: "hidden" },
  gridLine: { position: "absolute", backgroundColor: colors.grid },
  zoneLabel: { position: "absolute", width: 96, textAlign: "center", color: colors.muted, fontSize: 12 },
  pictureCanvas: { backgroundColor: "#13202a" },
  mapLabel: { position: "absolute", textAlign: "center", color: "#f6efdc", fontWeight: "700", textShadowColor: "#000", textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  mapLabelBusy: { color: "#ffe7a6" },
  mapLabelCity: { color: "#ffe7a6", fontWeight: "800" },
  zoomHint: { position: "absolute", left: 8, bottom: 6, color: "#f6efdc", fontSize: 11, backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: "hidden" },
  dot: { position: "absolute", width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: "#000" },
  dotMine: { borderColor: colors.text, borderWidth: 2 },
  dotPicked: { transform: [{ scale: 1.5 }] },
  pin: { position: "absolute", width: 18, height: 18, borderRadius: 9, backgroundColor: colors.red, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#000" },
  pinOld: { opacity: 0.55 },
  pinText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  picked: { color: colors.text, fontSize: 13 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  badge: { color: colors.ink, backgroundColor: colors.red, fontWeight: "800", fontSize: 12, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: "hidden" }
});
