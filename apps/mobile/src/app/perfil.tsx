import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BackButton } from "@/components/back-navigation";
import { AccountLegalConfirmations } from "@/components/AccountLegalConfirmations";
import { LeuretButton } from "@/components/LeuretButton";
import { colors, layout, radius, shadows } from "@/constants/theme";
import { ProfileOverview } from "@/components/ProfileOverview";
import { UserAvatar } from "@/components/UserAvatar";
import { useAuth } from "@/contexts/AuthContext";
import { useCompany } from "@/contexts/CompanyContext";
import {
  createAccountExportLink,
  deleteOwnAccount,
  exportAccountData,
  getAccountDeletionPreview,
  updateOwnAvatar,
} from "@/services/api";
import { uploadProfileMedia } from "@/services/media-upload-service";
import { ensureNotificationPermission } from "@/services/push-notification-service";
import { confirmAction, showAlert } from "@/utils/alert";
import {
  blockedDeletionMessage,
  deletionConfirmationMessage,
} from "@/utils/account-deletion";
import {
  prepareAvatarPhoto,
  type AvatarPhotoSource,
} from "@/utils/avatar-photo-picker";
import {
  loadOwnProfileDetails,
  type UserProfileDetails
} from "@/services/profile-details-service";

const DATA_RIGHTS_EMAIL = "privacidad@leurettech.com";

export default function ProfileScreen() {
  const { profile, user, updateProfile, refreshProfile, signOut } = useAuth();
  const { activeCompany } = useCompany();
  const { equipo } = useLocalSearchParams<{ equipo?: string }>();
  const completingTeamProfile = equipo === "1" && Boolean(activeCompany);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [notificationsOptIn, setNotificationsOptIn] = useState(Boolean(profile?.notifications_opt_in));
  const [saving, setSaving] = useState(false);
  const [accountAction, setAccountAction] = useState<"export" | "delete" | null>(null);
  const [details, setDetails] = useState<UserProfileDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  const loadDetails = useCallback(async () => {
    setDetailsLoading(true);
    setDetailsError(null);

    try {
      setDetails(await loadOwnProfileDetails());
    } catch (error) {
      setDetails(null);
      setDetailsError(
        error instanceof Error
          ? error.message
          : "No fue posible cargar tu perfil completo."
      );
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) void loadDetails();
    });

    return () => {
      active = false;
    };
  }, [loadDetails]);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (!active) return;
      setFullName(profile?.full_name ?? "");
      setPhone(profile?.phone ?? "");
      setNotificationsOptIn(Boolean(profile?.notifications_opt_in));
    });

    return () => {
      active = false;
    };
  }, [profile?.id, profile?.updated_at, profile?.full_name, profile?.phone, profile?.notifications_opt_in]);

  const initial = useMemo(
    () => (fullName.trim().charAt(0) || "P").toUpperCase(),
    [fullName],
  );

  const avatarUrl = profile?.avatar_url ?? null;

  const uploadAvatar = async (source: AvatarPhotoSource) => {
    let photo: Awaited<ReturnType<typeof prepareAvatarPhoto>>;
    try {
      photo = await prepareAvatarPhoto(source);
    } catch (error) {
      showAlert(
        "No se pudo abrir la foto",
        error instanceof Error ? error.message : "Inténtalo nuevamente."
      );
      return;
    }
    if (!photo) return;

    setAvatarBusy(true);
    try {
      const url = await uploadProfileMedia({
        mediaType: "avatar",
        fileData: photo.fileData,
        mimeType: photo.mimeType,
      });
      await updateOwnAvatar(url);
      await refreshProfile();
    } catch (error) {
      showAlert(
        "No se pudo actualizar la foto",
        error instanceof Error ? error.message : "Inténtalo nuevamente."
      );
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleChangeAvatar = () => {
    if (avatarBusy) return;

    if (Platform.OS === "web") {
      void uploadAvatar("library");
      return;
    }

    Alert.alert("Foto de perfil", "Elige de dónde tomar la foto.", [
      { text: "Galería", onPress: () => void uploadAvatar("library") },
      { text: "Cámara", onPress: () => void uploadAvatar("camera") },
      { text: "Cancelar", style: "cancel" },
    ]);
  };

  const handleRemoveAvatar = async () => {
    if (avatarBusy || !avatarUrl) return;

    const confirmed = await confirmAction({
      title: "Quitar foto de perfil",
      message: "Se mostrará la inicial de tu nombre en su lugar.",
      confirmText: "Quitar",
      destructive: true,
    });
    if (!confirmed) return;

    setAvatarBusy(true);
    try {
      await updateOwnAvatar(null);
      await refreshProfile();
    } catch (error) {
      showAlert(
        "No se pudo quitar la foto",
        error instanceof Error ? error.message : "Inténtalo nuevamente."
      );
    } finally {
      setAvatarBusy(false);
    }
  };

  const hasChanges =
    fullName.trim() !== (profile?.full_name ?? "").trim() ||
    phone.trim() !== (profile?.phone ?? "").trim() ||
    notificationsOptIn !== Boolean(profile?.notifications_opt_in);

  // Al unirse a un equipo, quien ya tiene nombre y teléfono puede entrar sin cambiar nada.
  const canSave = hasChanges || completingTeamProfile;

  const handleSave = async () => {
    if (saving || !canSave) return;
    if (completingTeamProfile && (fullName.trim().length < 2 || !/^\d{7,15}$/.test(phone.replace(/\D/g, "")))) {
      Alert.alert("Completa tus datos", "Escribe tu nombre completo y un teléfono válido.");
      return;
    }
    if (completingTeamProfile && !hasChanges) {
      router.replace("/(tabs)");
      return;
    }

    setSaving(true);
    const { error } = await updateProfile({ fullName, phone, notificationsOptIn });
    setSaving(false);

    if (error) {
      Alert.alert("No se pudo guardar", error);
      return;
    }

    // Al activar los avisos se pide el permiso del teléfono aquí, con contexto.
    const enablingNotifications = notificationsOptIn && !profile?.notifications_opt_in && Platform.OS !== "web";
    const notificationsAllowed = enablingNotifications ? await ensureNotificationPermission() : true;

    if (completingTeamProfile) {
      router.replace("/(tabs)");
      return;
    }

    await loadDetails();

    if (!notificationsAllowed) {
      Alert.alert(
        "Avisos bloqueados en el teléfono",
        "Guardamos tu preferencia, pero el teléfono no permite que Leuret muestre avisos. Actívalos en los ajustes del sistema.",
        [
          { text: "Ahora no", style: "cancel" },
          { text: "Abrir ajustes", onPress: () => void Linking.openSettings() },
        ],
      );
      return;
    }

    Alert.alert("Perfil actualizado", "Tus datos se guardaron correctamente.");
  };

  const openDataRightsRequest = async () => {
    const subject = encodeURIComponent(
      "Solicitud de derechos sobre datos — Leuret App"
    );
    const body = encodeURIComponent(
      "Hola LEURET TECH,\n\nDeseo ejercer el siguiente derecho sobre mis datos en Leuret App:\n\n[ ] Acceso\n[ ] Rectificación\n[ ] Cancelación\n[ ] Oposición\n[ ] Portabilidad\n\nDescripción de la solicitud:\n"
    );

    try {
      await Linking.openURL(
        `mailto:${DATA_RIGHTS_EMAIL}?subject=${subject}&body=${body}`
      );
    } catch (error) {
      Alert.alert(
        "No se pudo abrir el correo",
        `Escríbenos a ${DATA_RIGHTS_EMAIL} para ejercer tus derechos.`
      );
    }
  };

  const handleExportData = async () => {
    if (accountAction) return;

    setAccountAction("export");
    try {
      if (Platform.OS === "web") {
        const data = await exportAccountData();
        const json = JSON.stringify(data, null, 2);
        const date = new Date().toISOString().slice(0, 10);
        const fileName = `leuret-datos-${date}.json`;
        const blob = new Blob([json], { type: "application/json;charset=utf-8" });
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = objectUrl;
        anchor.download = fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(objectUrl);

        Alert.alert(
          "Exportación lista",
          "Se descargó una copia JSON de tus datos. Incluye enlaces para descargar tus documentos y fotos durante 24 horas."
        );
      } else {
        // En el teléfono, el navegador descarga el archivo con un enlace de
        // 10 minutos (compartir el JSON como texto falla si es grande).
        const link = await createAccountExportLink();
        await Linking.openURL(link.url);

        Alert.alert(
          "Exportación lista",
          "Se abrió el navegador para descargar tu archivo JSON. El enlace vence en 10 minutos y los enlaces a tus documentos y fotos, en 24 horas."
        );
      }
    } catch (error) {
      Alert.alert(
        "No se pudieron exportar los datos",
        error instanceof Error ? error.message : "Intenta nuevamente."
      );
    } finally {
      setAccountAction(null);
    }
  };

  const performDeleteAccount = async () => {
    if (accountAction) return;

    setAccountAction("delete");
    try {
      const result = await deleteOwnAccount();
      await signOut();
      router.replace("/login");

      if (result.storageCleanup.status === "queued_for_retry") {
        Alert.alert(
          "Cuenta eliminada",
          "Tu acceso fue deshabilitado y tus datos personales fueron anonimizados. Algunos archivos están pendientes y el sistema volverá a eliminarlos automáticamente."
        );
      } else {
        Alert.alert(
          "Cuenta eliminada",
          "Tu acceso fue deshabilitado, tus datos personales fueron anonimizados y tus documentos y fotos personales fueron eliminados."
        );
      }
    } catch (error) {
      Alert.alert(
        "No se pudo eliminar la cuenta",
        error instanceof Error ? error.message : "Intenta nuevamente."
      );
    } finally {
      setAccountAction(null);
    }
  };

  const handleDeleteAccount = async () => {
    if (accountAction) return;

    setAccountAction("delete");
    let preview: Awaited<ReturnType<typeof getAccountDeletionPreview>>;
    try {
      preview = await getAccountDeletionPreview();
    } catch (error) {
      Alert.alert(
        "No se pudo preparar la eliminación",
        error instanceof Error ? error.message : "Intenta nuevamente."
      );
      return;
    } finally {
      setAccountAction(null);
    }

    if (!preview.canDelete) {
      Alert.alert("Transfiere tus empresas primero", blockedDeletionMessage(preview.blockers));
      return;
    }

    Alert.alert(
      "Eliminar mi cuenta",
      deletionConfirmationMessage(preview),
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar definitivamente",
          style: "destructive",
          onPress: () => {
            void performDeleteAccount();
          },
        },
      ]
    );
  };
  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <View style={styles.header}>
          <BackButton fallback={activeCompany ? "/(tabs)" : profile?.role === "client" ? "/(client-tabs)/cuenta" : "/espacios"} />
          <Text style={styles.headerTitle}>Mi perfil</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            accessibilityLabel={avatarUrl ? "Cambiar foto de perfil" : "Agregar foto de perfil"}
            accessibilityRole="button"
            disabled={avatarBusy}
            onPress={handleChangeAvatar}
            style={({ pressed }) => [styles.avatarButton, pressed && styles.avatarPressed]}
          >
            <UserAvatar
              fallback={initial}
              size={82}
              style={styles.avatar}
              textStyle={styles.avatarText}
              uri={avatarUrl}
            />
            {avatarBusy ? (
              <View style={styles.avatarOverlay}>
                <ActivityIndicator color={colors.textLight} />
              </View>
            ) : null}
            <View style={styles.avatarBadge}>
              <Ionicons name="camera" size={14} color={colors.textLight} />
            </View>
          </Pressable>
          <View style={styles.avatarActions}>
            <Pressable disabled={avatarBusy} hitSlop={6} onPress={handleChangeAvatar}>
              <Text style={styles.avatarActionText}>
                {avatarUrl ? "Cambiar foto" : "Agregar foto"}
              </Text>
            </Pressable>
            {avatarUrl ? (
              <>
                <Text style={styles.avatarActionDivider}>·</Text>
                <Pressable disabled={avatarBusy} hitSlop={6} onPress={() => void handleRemoveAvatar()}>
                  <Text style={[styles.avatarActionText, styles.avatarActionDanger]}>Quitar</Text>
                </Pressable>
              </>
            ) : null}
          </View>
          <Text style={styles.title}>{completingTeamProfile ? "Completa tu perfil" : "Información personal"}</Text>
          <Text style={styles.subtitle}>
            {completingTeamProfile
              ? `Ya formas parte de ${activeCompany?.name}. Completa tus datos para que el equipo pueda identificarte.`
              : "Mantén tus datos actualizados para identificar tu cuenta."}
          </Text>

          <View style={styles.formCard}>
            <Text style={styles.label}>Nombre completo</Text>
            <View style={styles.inputContainer}>
              <Ionicons name="person-outline" size={19} color={colors.textMuted} />
              <TextInput
                autoCapitalize="words"
                autoComplete="name"
                maxLength={120}
                onChangeText={setFullName}
                placeholder="Tu nombre completo"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
                value={fullName}
              />
            </View>

            <Text style={styles.label}>Teléfono</Text>
            <View style={styles.inputContainer}>
              <Ionicons name="call-outline" size={19} color={colors.textMuted} />
              <TextInput
                autoComplete="tel"
                keyboardType="phone-pad"
                maxLength={30}
                onChangeText={setPhone}
                placeholder="Ej. 6000-0000"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
                value={phone}
              />
            </View>

            <Text style={styles.label}>Correo electrónico</Text>
            <View style={[styles.inputContainer, styles.readOnlyInput]}>
              <Ionicons name="mail-outline" size={19} color={colors.textMuted} />
              <Text style={styles.readOnlyText}>{user?.email ?? "Sin correo"}</Text>
              <Ionicons name="lock-closed" size={15} color={colors.textMuted} />
            </View>
            <Text style={styles.helperText}>
              El correo de acceso no se modifica desde esta pantalla.
            </Text>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: notificationsOptIn }}
              onPress={() => setNotificationsOptIn((enabled) => !enabled)}
              style={styles.notificationsOption}
            >
              <Ionicons name={notificationsOptIn ? "checkbox" : "square-outline"} size={23} color={colors.primary} />
              <Text style={styles.notificationsLabel}>Recibir avisos de solicitudes, presupuestos y facturas en mi dispositivo</Text>
            </Pressable>
          </View>

          <Pressable
            disabled={saving || !canSave}
            onPress={handleSave}
            accessibilityRole="button"
            accessibilityState={{ disabled: saving || !canSave }}
            style={({ pressed }) => [
              styles.saveButton,
              (saving || !canSave) && styles.saveButtonDisabled,
              pressed && styles.saveButtonPressed,
            ]}
          >
            {saving ? (
              <ActivityIndicator color={colors.textLight} size="small" />
            ) : (
              <>
                <Ionicons name="checkmark-circle-outline" size={20} color={colors.textLight} />
                <Text style={styles.saveButtonText}>{completingTeamProfile ? "Guardar y entrar al equipo" : "Guardar cambios"}</Text>
              </>
            )}
          </Pressable>

          <LeuretButton
            label="Membresía"
            icon="ribbon-outline"
            variant="secondary"
            accessibilityRole="button"
            onPress={() => router.push("/membresia")}
          />

          <LeuretButton
            label="Espacios de trabajo"
            icon="swap-horizontal-outline"
            variant="secondary"
            accessibilityRole="button"
            onPress={() => router.push("/espacios")}
          />

          <LeuretButton
            label="Sesiones activas"
            icon="phone-portrait-outline"
            variant="secondary"
            accessibilityRole="button"
            onPress={() => router.push("/sesiones")}
          />

          <ProfileOverview
            details={details}
            loading={detailsLoading}
            error={detailsError}
            onRetry={() => {
              void loadDetails();
            }}
          />

          <View style={styles.formCard}>
            <Text style={{ fontSize: 16, fontWeight: "900", color: colors.text, marginBottom: 12 }}>
              Privacidad y Legal
            </Text>
            
            <Pressable
              disabled={accountAction !== null}
              onPress={() => {
                void handleExportData();
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.border }}
            >
              <Ionicons name="download-outline" size={20} color={colors.accent} />
              <Text style={{ color: colors.text, fontSize: 14, fontWeight: "700" }}>Exportar mis datos, documentos y fotos</Text>
            </Pressable>

            <AccountLegalConfirmations key={user?.id} />

            <Pressable
              onPress={() => {
                void openDataRightsRequest();
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.border }}
            >
              <Ionicons name="mail-outline" size={20} color={colors.textSecondary} />
              <Text style={{ color: colors.text, fontSize: 14, fontWeight: "700" }}>Ejercer mis derechos sobre datos</Text>
            </Pressable>

            <Pressable
              disabled={accountAction !== null}
              onPress={() => {
                void handleDeleteAccount();
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 12 }}
            >
              <Ionicons name="trash-outline" size={20} color={colors.danger} />
              <Text style={{ color: colors.danger, fontSize: 14, fontWeight: "700" }}>Eliminar mi cuenta</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  notificationsOption: { minHeight: 48, marginTop: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  notificationsLabel: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "700" },
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: colors.surfaceDark },
  header: {
    height: 62,
    paddingHorizontal: layout.screenPadding,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerTitle: { color: colors.textLight, fontSize: 17, fontWeight: "900" },
  headerSpacer: { width: 44 },
  content: {
    flexGrow: 1,
    paddingHorizontal: layout.screenPadding,
    paddingTop: 30,
    paddingBottom: 40,
    backgroundColor: colors.background,
    alignItems: "center",
  },
  avatar: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.soft,
  },
  avatarText: { color: colors.textLight, fontSize: 30, fontWeight: "900" },
  avatarButton: { width: 82, height: 82 },
  avatarPressed: { opacity: 0.8 },
  avatarOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 41,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.background,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarActions: { marginTop: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  avatarActionText: { color: colors.primary, fontSize: 13, fontWeight: "800" },
  avatarActionDanger: { color: colors.danger },
  avatarActionDivider: { color: colors.textMuted, fontSize: 13 },
  title: { marginTop: 18, color: colors.text, fontSize: 24, fontWeight: "900" },
  subtitle: {
    maxWidth: 360,
    marginTop: 7,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
  },
  formCard: {
    width: "100%",
    maxWidth: layout.maxContentWidth,
    marginTop: 27,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    ...shadows.soft,
  },
  label: { marginTop: 14, marginBottom: 7, color: colors.text, fontSize: 12, fontWeight: "800" },
  inputContainer: {
    minHeight: 52,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  input: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 0 },
  readOnlyInput: { backgroundColor: colors.surfaceAlt },
  readOnlyText: { flex: 1, color: colors.textSecondary, fontSize: 14 },
  helperText: { marginTop: 7, color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  saveButton: {
    width: "100%",
    maxWidth: layout.maxContentWidth,
    minHeight: 54,
    marginTop: 20,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },
  saveButtonDisabled: { opacity: 0.45 },
  saveButtonPressed: { backgroundColor: colors.accentPressed, transform: [{ scale: 0.99 }] },
  saveButtonText: { color: colors.textLight, fontSize: 15, fontWeight: "900" },
});
