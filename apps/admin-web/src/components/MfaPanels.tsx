import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Copy, KeyRound, Loader2, ShieldCheck } from "lucide-react";

import { confirmMfa, enrollMfa, getMfaStatus, type MfaCredential, type MfaStatus } from "../api";
import { errorMessage } from "../utils/helpers";
import { AlertBanner, Field } from "./CommonUI";

interface MfaChallengeFormProps {
  loading: boolean;
  error: string | null;
  onSubmit: (credential: MfaCredential) => Promise<void>;
  onCancel: () => void;
}

/** Segundo paso del inicio de sesión: código de la app autenticadora o de recuperación. */
export function MfaChallengeForm({ loading, error, onSubmit, onCancel }: MfaChallengeFormProps) {
  const [value, setValue] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || loading) return;
    void onSubmit(useRecovery ? { recoveryCode: trimmed } : { code: trimmed.replace(/\s+/g, "") });
  }

  return (
    <form className="login-card" onSubmit={handleSubmit}>
      <div className="login-brand">
        <ShieldCheck size={28} aria-hidden="true" />
        <h1>Verificación en dos pasos</h1>
      </div>
      <p>
        {useRecovery
          ? "Escribe uno de tus códigos de recuperación. Cada uno sirve una sola vez."
          : "Escribe el código de 6 dígitos de tu app autenticadora."}
      </p>
      {error && <AlertBanner message={error} />}
      <Field label={useRecovery ? "Código de recuperación" : "Código de verificación"}>
        <input
          key={useRecovery ? "recovery" : "totp"}
          name="mfa-code"
          autoFocus
          autoComplete="one-time-code"
          inputMode={useRecovery ? "text" : "numeric"}
          maxLength={useRecovery ? 16 : 12}
          required
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </Field>
      <button className="button button-primary button-block" disabled={loading || !value.trim()} aria-busy={loading}>
        {loading ? <Loader2 className="spin" size={18} /> : <KeyRound size={18} />}
        Verificar
      </button>
      <button
        type="button"
        className="button button-secondary button-block"
        onClick={() => {
          setUseRecovery((current) => !current);
          setValue("");
        }}
      >
        {useRecovery ? "Usar el código de la app" : "Usar un código de recuperación"}
      </button>
      <button type="button" className="button button-secondary button-block" onClick={onCancel}>
        Volver al inicio de sesión
      </button>
    </form>
  );
}

interface MfaSetupCardProps {
  /** Se llama cuando la persona termina de guardar sus códigos de recuperación. */
  onFinished?: () => void;
}

type Enrollment = { secret: string; otpauthUri: string };

/** Estado y activación de la verificación en dos pasos de la cuenta actual. */
export function MfaSetupCard({ onFinished }: MfaSetupCardProps) {
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await getMfaStatus());
    } catch (loadError) {
      setError(errorMessage(loadError));
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      window.setTimeout(() => setCopied(null), 2500);
    } catch {
      setError("No se pudo copiar. Selecciona el texto y cópialo manualmente.");
    }
  }

  async function startEnrollment() {
    setBusy(true);
    setError(null);
    try {
      setEnrollment(await enrollMfa());
      setCode("");
    } catch (startError) {
      setError(errorMessage(startError));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const result = await confirmMfa(code.trim().replace(/\s+/g, ""));
      setRecoveryCodes(result.recoveryCodes);
      setEnrollment(null);
      setCode("");
      await loadStatus();
    } catch (confirmError) {
      setError(errorMessage(confirmError));
    } finally {
      setBusy(false);
    }
  }

  if (recoveryCodes) {
    return (
      <div>
        <ShieldCheck size={26} />
        <h2>Verificación en dos pasos activada</h2>
        <p>
          Guarda estos códigos de recuperación en un gestor de contraseñas. Se muestran una sola vez y cada uno sirve
          una vez si pierdes tu teléfono.
        </p>
        <pre
          aria-label="Códigos de recuperación"
          style={{ margin: "12px 0", padding: 12, borderRadius: 10, background: "#0b1728", userSelect: "all" }}
        >
          {recoveryCodes.join("\n")}
        </pre>
        <button type="button" className="button button-secondary" onClick={() => void copy("codes", recoveryCodes.join("\n"))}>
          <Copy size={16} /> {copied === "codes" ? "Copiado" : "Copiar códigos"}
        </button>
        <button
          type="button"
          className="button button-primary"
          style={{ marginLeft: 8 }}
          onClick={() => {
            setRecoveryCodes(null);
            onFinished?.();
          }}
        >
          Ya los guardé
        </button>
      </div>
    );
  }

  return (
    <div>
      <ShieldCheck size={26} />
      <h2>Verificación en dos pasos</h2>
      {error && <AlertBanner message={error} onClose={() => setError(null)} />}
      {!status && !error && <p>Cargando estado…</p>}
      {status && !status.configured && (
        <p>El servidor aún no tiene configurada la clave de cifrado (MFA_ENCRYPTION_KEY). Configúrala antes de activar.</p>
      )}
      {status?.configured && status.enabled && (
        <p>
          <CheckCircle2 size={16} aria-hidden="true" style={{ verticalAlign: "-3px", marginRight: 6 }} />
          Activada para esta cuenta{status.sessionVerified ? " y verificada en esta sesión." : "."}
        </p>
      )}
      {status?.configured && !status.enabled && !enrollment && (
        <>
          <p>Protege el panel con un código temporal de tu app autenticadora (Google Authenticator, Microsoft Authenticator, 1Password o Authy).</p>
          <button type="button" className="button button-primary" disabled={busy} aria-busy={busy} onClick={() => void startEnrollment()}>
            {busy ? <Loader2 className="spin" size={16} /> : <KeyRound size={16} />}
            Activar
          </button>
        </>
      )}
      {enrollment && (
        <form onSubmit={confirm}>
          <p>
            En tu app autenticadora agrega una cuenta nueva con «Ingresar clave de configuración» y pega esta clave (tipo
            basado en tiempo). En el teléfono también puedes abrir el enlace.
          </p>
          <pre style={{ margin: "12px 0", padding: 12, borderRadius: 10, background: "#0b1728", userSelect: "all", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
            {enrollment.secret}
          </pre>
          <button type="button" className="button button-secondary" onClick={() => void copy("secret", enrollment.secret)}>
            <Copy size={16} /> {copied === "secret" ? "Copiada" : "Copiar clave"}
          </button>
          <a className="button button-secondary" style={{ marginLeft: 8 }} href={enrollment.otpauthUri}>
            Abrir en la app
          </a>
          <div style={{ marginTop: 14 }}>
            <Field label="Código de 6 dígitos">
              <input
                name="mfa-confirm-code"
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={12}
                required
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </Field>
            <button className="button button-primary button-block" disabled={busy || !code.trim()} aria-busy={busy}>
              {busy ? <Loader2 className="spin" size={16} /> : <CheckCircle2 size={16} />}
              Confirmar y activar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
