import { Ionicons } from "@expo/vector-icons";
import { useCallback, useRef, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";

import { LeuretButton } from "@/components/LeuretButton";
import { LeuretEmptyState } from "@/components/LeuretEmptyState";
import { LeuretFeedback } from "@/components/LeuretFeedback";
import { LeuretLoading } from "@/components/LeuretLoading";
import { colors, radius } from "@/constants/theme";
import {
  describeDevice,
  listActiveSessions,
  revokeOtherSessions,
  revokeSession,
  type ActiveSession,
} from "@/services/sessions-service";
import { confirmAction } from "@/utils/alert";
import { timeAgo } from "@/utils/job-requests";

function messageFor(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function ActiveSessionsScreen() {
  const [sessions, setSessions] = useState<ActiveSession[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const requestNumber = useRef(0);

  const load = useCallback(async (showRefresh = false) => {
    const number = ++requestNumber.current;
    if (showRefresh) setRefreshing(true);
    try {
      const list = await listActiveSessions();
      if (number !== requestNumber.current) return;
      setSessions(list);
      setError(null);
    } catch (loadError) {
      if (number !== requestNumber.current) return;
      setError(messageFor(loadError, "No pudimos cargar las sesiones."));
    } finally {
      if (number === requestNumber.current) setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function handleRevoke(session: ActiveSession) {
    const confirmed = await confirmAction({
      title: "Cerrar sesión",
      message: `Se cerrará la sesión de ${describeDevice(session.userAgent)}. Tendrá que iniciar sesión de nuevo.`,
      confirmText: "Cerrar sesión",
      destructive: true,
    });
    if (!confirmed) return;
    setBusyId(session.id);
    setNotice(null);
    try {
      await revokeSession(session.id);
      setNotice("Sesión cerrada.");
      await load();
    } catch (revokeError) {
      setError(messageFor(revokeError, "No pudimos cerrar la sesión."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevokeOthers() {
    const confirmed = await confirmAction({
      title: "Cerrar las demás sesiones",
      message: "Se cerrarán todas las sesiones excepto la de este dispositivo.",
      confirmText: "Cerrar todas",
      destructive: true,
    });
    if (!confirmed) return;
    setBusyId("all");
    setNotice(null);
    try {
      await revokeOtherSessions();
      setNotice("Se cerraron las demás sesiones.");
      await load();
    } catch (revokeError) {
      setError(messageFor(revokeError, "No pudimos cerrar las demás sesiones."));
    } finally {
      setBusyId(null);
    }
  }

  if (!sessions && !error) {
    return <LeuretLoading message="Cargando sesiones…" fullScreen />;
  }

  const others = (sessions ?? []).filter((session) => !session.isCurrent);

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
    >
      <Text style={styles.intro}>
        Estos son los dispositivos con la sesión abierta en tu cuenta. Si no reconoces alguno, ciérralo y cambia tu contraseña.
      </Text>

      {error ? (
        <LeuretFeedback
          title="No pudimos completar la acción"
          message={error}
          tone="error"
          actionLabel="Reintentar"
          onAction={() => {
            setError(null);
            void load();
          }}
        />
      ) : null}
      {notice ? <LeuretFeedback title={notice} tone="success" compact /> : null}

      {sessions && sessions.length === 0 ? (
        <LeuretEmptyState icon="phone-portrait-outline" title="Sin sesiones activas" description="No hay sesiones abiertas." compact />
      ) : null}

      {(sessions ?? []).map((session) => (
        <View key={session.id} style={styles.card}>
          <View style={styles.row}>
            <View style={styles.icon}>
              <Ionicons name="phone-portrait-outline" size={22} color={colors.primary} />
            </View>
            <View style={styles.body}>
              <Text style={styles.title}>{describeDevice(session.userAgent)}</Text>
              <Text style={styles.meta}>
                {session.isCurrent ? "Este dispositivo · " : ""}
                {session.lastUsedAt ? `Activa ${timeAgo(session.lastUsedAt)}` : `Iniciada ${timeAgo(session.createdAt)}`}
              </Text>
              {session.ipAddress ? <Text style={styles.meta}>IP {session.ipAddress}</Text> : null}
            </View>
          </View>
          {!session.isCurrent ? (
            <LeuretButton
              label="Cerrar esta sesión"
              icon="log-out-outline"
              variant="secondary"
              loading={busyId === session.id}
              disabled={busyId !== null}
              onPress={() => void handleRevoke(session)}
            />
          ) : null}
        </View>
      ))}

      {others.length > 0 ? (
        <LeuretButton
          label="Cerrar todas las demás sesiones"
          icon="shield-checkmark-outline"
          variant="danger"
          loading={busyId === "all"}
          disabled={busyId !== null}
          onPress={() => void handleRevokeOthers()}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40, gap: 12 },
  intro: { color: colors.textSecondary, lineHeight: 20 },
  card: {
    padding: 14,
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderColor: colors.border,
    borderWidth: 1,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: colors.text, fontSize: 16, fontWeight: "900" },
  meta: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
});
