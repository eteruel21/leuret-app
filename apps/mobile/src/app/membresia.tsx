import { Ionicons } from "@expo/vector-icons";
import { useCallback, useState } from "react";
import { Linking, Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";

import { LeuretButton } from "@/components/LeuretButton";
import { LeuretFeedback } from "@/components/LeuretFeedback";
import { LeuretLoading } from "@/components/LeuretLoading";
import { colors, radius } from "@/constants/theme";
import {
  describePlanAccess,
  formatPlanPrice,
  getMembership,
  listMembershipPlans,
  startMembershipTrial,
  type MembershipPlan,
  type MembershipStatus,
} from "@/services/membership-service";

const WEB_URL = "https://app.leurettech.com/";

function messageFor(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es-PA", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "America/Panama",
  }).format(new Date(value));
}

function statusText(status: MembershipStatus) {
  if (status.plan === "trial" && status.trial) {
    const label = status.trial.kind === "founder" ? "Membresía fundadora" : "Prueba gratuita";
    return `${label} activa hasta el ${formatDate(status.trial.endsAt)}.`;
  }
  if (status.trial) return `Tu prueba terminó el ${formatDate(status.trial.endsAt)}. Tienes el plan Gratis (calculadoras).`;
  return "Tienes el plan Gratis (calculadoras).";
}

export default function MembershipScreen() {
  // Los precios y la compra solo se muestran en la web. En iOS y Android la
  // suscripción se gestiona fuera de la app (regla 3.1.1 de Apple).
  const isWeb = Platform.OS === "web";
  const [status, setStatus] = useState<MembershipStatus | null>(null);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [starting, setStarting] = useState(false);

  const load = useCallback(async (showRefresh = false) => {
    if (showRefresh) setRefreshing(true);
    try {
      const [nextStatus, nextPlans] = await Promise.all([
        getMembership(),
        isWeb ? listMembershipPlans() : Promise.resolve([] as MembershipPlan[]),
      ]);
      setStatus(nextStatus);
      setPlans(nextPlans);
      setError(null);
    } catch (loadError) {
      setError(messageFor(loadError, "No pudimos cargar tu membresía."));
    } finally {
      setLoaded(true);
      setRefreshing(false);
    }
  }, [isWeb]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function handleStartTrial() {
    setStarting(true);
    setError(null);
    try {
      setStatus(await startMembershipTrial());
    } catch (startError) {
      setError(messageFor(startError, "No pudimos activar la prueba."));
    } finally {
      setStarting(false);
    }
  }

  if (!loaded) return <LeuretLoading message="Cargando membresía…" fullScreen />;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
    >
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

      {status ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Tu membresía</Text>
          <Text style={styles.text}>{statusText(status)}</Text>
          {isWeb && status.canStartTrial ? (
            <LeuretButton
              label="Activar prueba de 7 días"
              icon="rocket-outline"
              loading={starting}
              onPress={() => void handleStartTrial()}
            />
          ) : null}
        </View>
      ) : null}

      {isWeb ? (
        <>
          <Text style={styles.sectionTitle}>Planes</Text>
          {plans.map((plan) => (
            <View key={plan.id} style={styles.card}>
              <View style={styles.planHeader}>
                <Text style={styles.cardTitle}>{plan.name}</Text>
                <Text style={styles.price}>
                  {formatPlanPrice(plan.monthlyPriceCents)}
                  {plan.monthlyPriceCents > 0 ? <Text style={styles.perMonth}> / mes</Text> : null}
                </Text>
              </View>
              <Text style={styles.text}>{describePlanAccess(plan)}</Text>
            </View>
          ))}
          <LeuretFeedback
            title="Pago con tarjeta próximamente"
            message="Por ahora puedes activar la prueba. Te avisaremos cuando puedas suscribirte."
            tone="info"
            compact
          />
        </>
      ) : (
        <View style={styles.card}>
          <View style={styles.row}>
            <Ionicons name="globe-outline" size={22} color={colors.primary} />
            <Text style={[styles.text, styles.flex]}>
              Administra tu plan y tu suscripción desde la versión web de Leuret.
            </Text>
          </View>
          <LeuretButton
            label="Abrir la versión web"
            icon="open-outline"
            variant="secondary"
            onPress={() => void Linking.openURL(WEB_URL)}
          />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40, gap: 12 },
  card: {
    padding: 14,
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderColor: colors.border,
    borderWidth: 1,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  planHeader: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: "900" },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: "900", marginTop: 8 },
  price: { color: colors.text, fontSize: 18, fontWeight: "900" },
  perMonth: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  text: { color: colors.textSecondary, lineHeight: 20 },
});
