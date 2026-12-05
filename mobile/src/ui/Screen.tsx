import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { colors } from "./theme";

/** The pull-down spinner for any ScrollView: the spinner shows until `onRefresh` settles. Undefined when there is nothing to refresh. */
export function usePullToRefresh(onRefresh?: () => Promise<unknown> | void) {
  const [refreshing, setRefreshing] = useState(false);
  if (!onRefresh) return undefined;
  const pull = () => {
    setRefreshing(true);
    void Promise.resolve(onRefresh()).catch(() => {}).finally(() => setRefreshing(false));
  };
  return <RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={colors.gold} colors={[colors.gold]} progressBackgroundColor={colors.panel} />;
}

type Reload = () => Promise<unknown> | void;
const PullContext = createContext<Set<{ current: Reload }> | null>(null);

/**
 * A part of a page with data of its own (activity, map, my characters...) joins the page's pull-to-refresh, so pulling down
 * really fetches what is on screen. Outside a Screen it does nothing.
 */
export function useOnPull(reload: Reload): void {
  const parts = useContext(PullContext);
  const latest = useRef(reload);
  latest.current = reload;
  useEffect(() => {
    if (!parts) return;
    parts.add(latest);
    return () => { parts.delete(latest); };
  }, [parts]);
}

/** A tab's scrolling page. With `onRefresh`, pulling down refreshes it and its parts (the spinner shows until they all settle). */
export function Screen({ children, onRefresh }: { children: ReactNode; onRefresh?: Reload }) {
  const [parts] = useState(() => new Set<{ current: Reload }>());
  const refreshControl = usePullToRefresh(onRefresh ? () => Promise.allSettled([onRefresh(), ...[...parts].map((part) => part.current())]) : undefined);
  return <PullContext.Provider value={parts}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
      {children}
    </ScrollView>
  </PullContext.Provider>;
}

const styles = StyleSheet.create({ content: { padding: 24, paddingBottom: 36, gap: 12 } });
