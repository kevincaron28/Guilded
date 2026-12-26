// Settings > Online account: name, appear offline, cloud save, recovery code, delete. The account is made by itself on first
// connect (a guest account): the recovery code is how a player keeps it when they change phones.
import { useEffect, useState } from "react";
import { Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { Panel, say } from "../game/gameKit";
import { TITLE } from "../play/font";
import { phoneIdentity, parseRecovery, recoveryCode } from "./identity";
import { useLink } from "./shared";
import { describe, restore, snapshot } from "./cloud";
import { HubError } from "./FriendsPage";
import { ago, ow } from "./words";

export function OnlineCard({ lang }: { lang: Lang }) {
  const link = useLink();
  const me = link.me;
  const [name, setName] = useState(me?.name ?? "");
  const [code, setCode] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [askCloud, setAskCloud] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const myName = me?.name;
  useEffect(() => { if (myName) setName(myName); }, [myName]);

  const showCode = async () => {
    if (code) { setCode(null); return; }
    const id = await phoneIdentity.load();
    if (id) setCode(recoveryCode(id.id, id.key));
  };
  const useCode = () => {
    const parsed = parseRecovery(typed);
    if (!parsed) { setNote(ow(lang, "badCode")); return; }
    setNote(null); setTyped(""); setCode(null);
    void link.restore(parsed.id, parsed.key);
  };
  const backup = async () => { const data = await snapshot(); if (data) link.saveCloud(data); };
  const cloud = askCloud ? link.cloud : null;
  const found = cloud?.data ? describe(cloud.data) : null;

  return <Panel>
    {link.recallOffer ? <View style={st.ask}>
      <Text style={st.text}>{ow(lang, "recallOffer", { name: `${link.recallOffer.name}#${link.recallOffer.tag}` })}</Text>
      <View style={[st.row, { marginTop: 8 }]}>
        <Pressable onPress={() => void link.switchToRecalled()} style={[st.btn, st.danger]} accessibilityRole="button"><Text style={st.btnText}>{ow(lang, "recallSwitch")}</Text></Pressable>
        <Pressable onPress={() => link.keepMine()} style={st.btn} accessibilityRole="button"><Text style={st.btnText}>{ow(lang, "recallKeep")}</Text></Pressable>
      </View>
    </View> : null}
    {!me ? <Text style={say.body}>{ow(lang, "notOnline")}</Text> : <>
      <Text style={st.label}>{ow(lang, "name").toUpperCase()} · #{me.tag}</Text>
      <View style={st.row}>
        <TextInput value={name} onChangeText={(t) => setName(t.slice(0, 16))} style={st.input} maxLength={16} />
        <Pressable onPress={() => link.rename(name)} disabled={name.trim() === me.name || name.trim().length < 3} style={[st.btn, (name.trim() === me.name || name.trim().length < 3) && { opacity: 0.4 }]} accessibilityRole="button">
          <Text style={st.btnText}>{ow(lang, "save")}</Text>
        </Pressable>
      </View>
      <View style={[st.row, { marginTop: 10, justifyContent: "space-between" }]}>
        <Text style={st.text}>{ow(lang, "appearOffline")}</Text>
        <Switch value={me.hidden} onValueChange={(on) => link.hide(on)} trackColor={{ true: colors.gold, false: "#3a2c4c" }} />
      </View>

      <Text style={[st.label, { marginTop: 16 }]}>{ow(lang, "cloudSave").toUpperCase()}</Text>
      <Text style={say.small}>{ow(lang, "cloudAuto")}</Text>
      {link.savedAt ? <Text style={st.small}>{ow(lang, "savedAt", { when: ago(lang, link.savedAt) })}</Text> : null}
      <View style={[st.row, { marginTop: 8 }]}>
        <Pressable onPress={() => void backup()} style={st.btn} accessibilityRole="button"><Text style={st.btnText}>{ow(lang, "backupNow")}</Text></Pressable>
        <Pressable onPress={() => { setAskCloud(true); link.loadCloud(); }} style={st.btn} accessibilityRole="button"><Text style={st.btnText}>{ow(lang, "restoreCloud")}</Text></Pressable>
      </View>
      {askCloud && cloud ? cloud.data && found ? <View style={st.ask}>
        <Text style={st.text}>{ow(lang, "cloudFound", { when: new Date(cloud.at).toLocaleString(lang === "fr" ? "fr-CA" : "en-CA"), n: found.heroes, lvl: found.best })}</Text>
        <View style={[st.row, { marginTop: 8 }]}>
          <Pressable onPress={() => { void restore(cloud.data!).then((ok) => { setAskCloud(false); setNote(ok ? ow(lang, "restored") : ow(lang, "err_server")); }); }} style={[st.btn, st.danger]} accessibilityRole="button"><Text style={st.btnText}>{ow(lang, "replace")}</Text></Pressable>
          <Pressable onPress={() => setAskCloud(false)} style={st.btn} accessibilityRole="button"><Text style={st.btnText}>{ow(lang, "cancel")}</Text></Pressable>
        </View>
      </View> : <Text style={st.small}>{ow(lang, "cloudEmpty")}</Text> : null}

      <Text style={[st.label, { marginTop: 16 }]}>{ow(lang, "recovery").toUpperCase()}</Text>
      <Text style={say.small}>{ow(lang, "recoveryNote")}</Text>
      {code ? <Text style={st.code} selectable>{code}</Text> : null}
      <View style={[st.row, { marginTop: 8 }]}>
        <Pressable onPress={() => void showCode()} style={st.btn} accessibilityRole="button"><Text style={st.btnText}>{code ? ow(lang, "hide") : ow(lang, "show")}</Text></Pressable>
        {code ? <Pressable onPress={() => void Share.share({ message: code }).catch(() => {})} style={st.btn} accessibilityRole="button"><Text style={st.btnText}>{ow(lang, "shareCode")}</Text></Pressable> : null}
      </View>
    </>}
    <Text style={[st.label, { marginTop: 16 }]}>{ow(lang, "useCode").toUpperCase()}</Text>
    <View style={st.row}>
      <TextInput value={typed} onChangeText={setTyped} placeholder="XXXX-XXXX-..." placeholderTextColor="#6d6380" autoCapitalize="characters" autoCorrect={false} style={st.input} />
      <Pressable onPress={useCode} disabled={!typed.trim()} style={[st.btn, !typed.trim() && { opacity: 0.4 }]} accessibilityRole="button"><Text style={st.btnText}>{ow(lang, "useCodeBtn")}</Text></Pressable>
    </View>
    {note ? <Text style={st.small}>{note}</Text> : null}
    <HubError lang={lang} link={link} />
    {me ? <Pressable onPress={() => { if (deleting) { setDeleting(false); link.forget(); setNote(ow(lang, "deleted")); } else setDeleting(true); }} style={{ marginTop: 16 }} accessibilityRole="button">
      <Text style={{ color: "#e0624f", fontWeight: "700" }}>{deleting ? ow(lang, "deleteSure") : ow(lang, "deleteAccount")}</Text>
    </Pressable> : null}
  </Panel>;
}

const st = StyleSheet.create({
  label: { ...TITLE, color: "#ffd98a", fontSize: 15, marginBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  input: { flex: 1, minWidth: 140, minHeight: 46, backgroundColor: "rgba(0,0,0,0.55)", borderWidth: 2, borderColor: "#7a5a24", borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, color: "#fff3d0", fontSize: 16, fontWeight: "700" },
  btn: { minHeight: 46, justifyContent: "center", borderWidth: 2, borderColor: "#ffb52e", borderBottomWidth: 4, borderBottomColor: "#7a4a10", borderRadius: 14, backgroundColor: "rgba(18,8,24,0.86)", paddingHorizontal: 14, paddingVertical: 6 },
  danger: { borderColor: "#e0624f", borderBottomColor: "#6a1a10" },
  btnText: { ...TITLE, color: "#ffd98a", fontSize: 16, fontWeight: "800" },
  text: { color: colors.text, fontSize: 14, flexShrink: 1 },
  small: { color: "#d8cbb4", fontSize: 13, marginTop: 6 },
  ask: { marginTop: 8, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: "#6b5326", backgroundColor: "#1d1426" },
  code: { color: "#ffd36a", fontWeight: "800", fontSize: 13, letterSpacing: 1, marginTop: 8, fontFamily: "monospace" }
});
