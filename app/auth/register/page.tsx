"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useMutation } from "@/hooks/useMutation";
import PlayerClaimPicker, {
  CandidateDetails,
  useClaimCandidates,
  type ClaimCandidate,
} from "@/app/components/PlayerClaimPicker";

const cities = ["Lomé", "Kara", "Sokodé", "Atakpamé", "Dapaong", "Tsévié", "Kpalimé", "Autre"];

type PlayerMode = "claim" | "new" | "none";

const MODES: { value: PlayerMode; label: string; description: string }[] = [
  { value: "claim", label: "J'ai déjà joué", description: "Je retrouve mon profil existant" },
  { value: "new", label: "Nouveau joueur", description: "Je crée mon profil" },
  { value: "none", label: "Visiteur", description: "Pas de profil joueur" },
];

/** Pseudo de joueur → nom d'utilisateur valide (lettres, chiffres, _ ; 3 à 24). */
function usernameFromPseudo(pseudo: string): string | null {
  const u = pseudo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
  return u.length >= 3 ? u : null;
}

export default function RegisterPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    email: "", username: "", password: "", confirmPassword: "", city: "", acceptTerms: false,
  });
  const [mode, setMode] = useState<PlayerMode>("new");
  const [claimed, setClaimed] = useState<ClaimCandidate | null>(null);
  const [claimMessage, setClaimMessage] = useState("");
  const { mutate, loading } = useMutation("/api/auth/register");
  // Dès l'étape 1 : le nom d'utilisateur saisi correspond-il à un joueur existant ?
  const { results: matches } = useClaimCandidates(step === 1 && !claimed ? form.username : "");

  // Revendiquer un joueur : le nom d'utilisateur prend son pseudo (le texte
  // tapé n'était souvent qu'un début de recherche, ex. « kha » pour « Khaos »).
  const selectClaim = (c: ClaimCandidate | null) => {
    setClaimed(c);
    if (!c) return;
    const fromPseudo = usernameFromPseudo(c.pseudo);
    if (fromPseudo) setForm((f) => ({ ...f, username: fromPseudo }));
  };
  const claimFromStep1 = (c: ClaimCandidate) => {
    selectClaim(c);
    setMode("claim");
  };
  const cancelClaim = () => {
    setClaimed(null);
    setMode("new");
  };

  const update =(field: string, value: string | boolean) => setForm({ ...form, [field]: value });

  const goToStep2 = () => {
    if (form.password !== form.confirmPassword) {
      toast.error("Les mots de passe ne correspondent pas.");
      return;
    }
    setStep(2);
  };

  const canSubmit = form.acceptTerms && !loading && (mode !== "claim" || claimed !== null);

  const handleRegister = async () => {
    const player =
      mode === "claim" && claimed
        ? { mode, playerId: claimed.id, message: claimMessage.trim() || undefined }
        : mode === "new"
          ? { mode, city: form.city || undefined }
          : undefined;
    const result = await mutate({ email: form.email, username: form.username, password: form.password, player });
    if (!result) return;
    if (mode === "claim" && claimed) {
      toast.success(`Demande envoyée : un admin va vérifier que vous êtes bien ${claimed.pseudo}.`);
    }
    router.push(`/auth/verify-email?email=${encodeURIComponent(form.email)}`);
  };

  return (
    <div className="min-h-[calc(100vh-120px)] flex items-center justify-center px-6 py-8 bg-[radial-gradient(ellipse_at_50%_0%,rgba(79,195,247,0.06)_0%,transparent_60%)]">
      <div className="w-full max-w-[460px]">

        {/* Logo */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-2 mb-2">
            <span className="font-black text-2xl bg-gradient-to-br from-[var(--accent-green)] to-[var(--accent-blue)] bg-clip-text text-transparent">
              GamePedia
            </span>
            <span className="bg-[var(--accent-gold)] text-black text-[0.7rem] font-bold px-1.5 py-0.5 rounded">TG</span>
          </div>
          <h1 className="text-[1.375rem] font-bold text-[var(--text-primary)] mb-1">Créer un compte</h1>
          <p className="text-sm text-[var(--text-muted)]">Rejoignez la communauté esport togolaise</p>
        </div>

        {/* Step indicator */}
        <div className="flex items-center justify-center gap-2 mb-6">
          {[1, 2].map((s) => (
            <div key={s} className="flex items-center gap-2">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-[0.8rem] border ${step >= s ? "bg-[var(--accent-green)] border-[var(--accent-green)] text-black" : "bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-muted)]"}`}>
                {s}
              </div>
              {s < 2 && <div className={`w-10 h-px ${step > s ? "bg-[var(--accent-green)]" : "bg-[var(--border)]"}`} />}
            </div>
          ))}
        </div>

        {/* Form card */}
        <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-8">
          {step === 1 && (
            <div className="flex flex-col gap-[1.125rem]">
              <h2 className="text-base font-semibold text-[var(--text-primary)] mb-1">Informations de compte</h2>
              <FormField label="Adresse email" type="email" value={form.email} onChange={(v) => update("email", v)} placeholder="votre@email.com" />
              <FormField label="Nom d'utilisateur" type="text" value={form.username} onChange={(v) => update("username", v)} placeholder="MonPseudo" hint="Identifiant de votre compte. Si vous êtes un nouveau joueur, ce sera aussi votre pseudo public." />
              {claimed ? (
                <div className="-mt-2 rounded-lg border border-[var(--accent-green)] bg-[color-mix(in_srgb,var(--accent-green)_8%,transparent)] px-3.5 py-3 flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[0.82rem] text-[var(--text-primary)]">
                      ✓ Vous serez rattaché au joueur <strong>{claimed.pseudo}</strong>
                    </div>
                    <div className="text-[0.72rem] text-[var(--text-muted)] mt-0.5">
                      Après vérification par un admin. Nom d&apos;utilisateur ajusté sur votre pseudo (modifiable ci-dessus).
                    </div>
                  </div>
                  <button type="button" onClick={cancelClaim} className="text-[0.78rem] text-[var(--accent-blue)] bg-transparent border-none cursor-pointer p-0 hover:underline shrink-0">
                    Ce n&apos;est pas moi
                  </button>
                </div>
              ) : matches.length > 0 && (
                <div className="-mt-2 rounded-lg border border-[var(--accent-gold)] bg-[color-mix(in_srgb,var(--accent-gold)_6%,transparent)] px-3.5 py-3">
                  <div className="text-[0.8rem] text-[var(--text-primary)] mb-2">
                    Ce pseudo correspond à {matches.length > 1 ? "des joueurs déjà enregistrés" : "un joueur déjà enregistré"}. C&apos;est vous ?
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {matches.slice(0, 3).map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border)] px-3 py-2">
                        <div className="min-w-0">
                          <div className="text-[0.85rem] font-semibold text-[var(--text-primary)]">{c.pseudo}</div>
                          <CandidateDetails candidate={c} />
                        </div>
                        <button
                          type="button"
                          onClick={() => claimFromStep1(c)}
                          className="shrink-0 px-3 py-1.5 rounded-md border-none text-[0.78rem] font-semibold cursor-pointer bg-[var(--accent-green)] text-black hover:opacity-90"
                        >
                          C&apos;est moi
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <FormField label="Mot de passe" type="password" value={form.password} onChange={(v) => update("password", v)} placeholder="Minimum 8 caractères" />
              <FormField label="Confirmer le mot de passe" type="password" value={form.confirmPassword} onChange={(v) => update("confirmPassword", v)} placeholder="Répétez le mot de passe" />
              <button
                onClick={goToStep2}
                className="w-full py-3 rounded-lg border-none font-bold text-[0.95rem] cursor-pointer mt-1 bg-[var(--accent-green)] text-black"
              >
                Continuer →
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-[1.125rem]">
              <h2 className="text-base font-semibold text-[var(--text-primary)] mb-1">Profil joueur</h2>

              <div className="grid grid-cols-3 gap-2">
                {MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setMode(m.value)}
                    className={`rounded-lg border px-2 py-2.5 text-left cursor-pointer transition-colors ${mode === m.value ? "border-[var(--accent-green)] bg-[color-mix(in_srgb,var(--accent-green)_10%,transparent)]" : "border-[var(--border)] bg-[var(--bg-primary)]"}`}
                  >
                    <div className={`text-[0.82rem] font-semibold ${mode === m.value ? "text-[var(--accent-green)]" : "text-[var(--text-primary)]"}`}>{m.label}</div>
                    <div className="text-[0.7rem] text-[var(--text-muted)] leading-snug mt-0.5">{m.description}</div>
                  </button>
                ))}
              </div>

              {mode === "claim" && (
                <PlayerClaimPicker
                  autoFocus
                  initialQuery={form.username}
                  selected={claimed}
                  onSelect={selectClaim}
                  message={claimMessage}
                  onMessageChange={setClaimMessage}
                />
              )}
              {mode === "claim" && claimed && (
                <p className="-mt-2 text-[0.75rem] text-[var(--text-muted)]">
                  Nom d&apos;utilisateur du compte : <strong className="text-[var(--text-secondary)]">{form.username}</strong>{" "}
                  (<button type="button" onClick={() => setStep(1)} className="text-[var(--accent-blue)] bg-transparent border-none cursor-pointer p-0 hover:underline">modifier</button>)
                </p>
              )}

              {mode === "new" && (
                <div>
                  <p className="text-[0.8rem] text-[var(--text-secondary)] mb-3">
                    Votre pseudo public sera <strong className="text-[var(--text-primary)]">{form.username || "…"}</strong>.
                    Si vous avez déjà joué un tournoi, choisissez plutôt « J&apos;ai déjà joué » pour garder votre palmarès.
                  </p>
                  <label className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">Ville (optionnel)</label>
                  <select
                    value={form.city}
                    onChange={(e) => update("city", e.target.value)}
                    className={`w-full bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg px-3.5 py-2.5 text-[0.9rem] outline-none ${form.city ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"}`}
                  >
                    <option value="">Sélectionner votre ville</option>
                    {cities.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              )}

              {mode === "none" && (
                <p className="text-[0.8rem] text-[var(--text-secondary)]">
                  Vous pourrez suivre les tournois et classements. Pour participer aux défis ou apparaître dans les classements, il faut un profil joueur.
                </p>
              )}

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.acceptTerms}
                  onChange={(e) => update("acceptTerms", e.target.checked)}
                  className="accent-[var(--accent-green)] w-4 h-4 mt-0.5 shrink-0"
                />
                <span className="text-[0.82rem] text-[var(--text-secondary)] leading-relaxed">
                  J&apos;accepte les{" "}
                  <a href="#" className="text-[var(--accent-green)] no-underline hover:underline">conditions d&apos;utilisation</a>
                  {" "}et la{" "}
                  <a href="#" className="text-[var(--accent-green)] no-underline hover:underline">politique de confidentialité</a>
                </span>
              </label>

              <div className="flex gap-3">
                <button
                  onClick={() => setStep(1)}
                  className="flex-1 py-3 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-secondary)] font-medium text-[0.9rem] cursor-pointer"
                >
                  ← Retour
                </button>
                <button
                  disabled={!canSubmit}
                  onClick={handleRegister}
                  className={`flex-[2] py-3 rounded-lg border-none font-bold text-[0.95rem] transition-opacity disabled:cursor-not-allowed ${canSubmit ?"bg-[var(--accent-green)] text-black cursor-pointer" : "bg-[var(--border)] text-[var(--text-muted)] cursor-not-allowed"}`}
                >
                  {loading ? "Création..." : "Créer mon compte"}
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="text-center text-sm text-[var(--text-muted)] mt-5">
          Déjà un compte ?{" "}
          <Link href="/auth/login" className="text-[var(--accent-green)] font-semibold no-underline hover:underline">
            Se connecter
          </Link>
        </p>
      </div>
    </div>
  );
}

function FormField({ label, type, value, onChange, placeholder, hint }: {
  label: string; type: string; value: string;
  onChange: (v: string) => void; placeholder: string; hint?: string;
}) {
  const [visible, setVisible] = useState(false);
  const isPassword = type === "password";
  return (
    <div>
      <label className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">{label}</label>
      <div className="relative">
        <input
          type={isPassword && visible ? "text" : type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full bg-[var(--bg-primary)] border border-[var(--border)] focus:border-[var(--accent-green)] rounded-lg text-[var(--text-primary)] pl-3.5 ${isPassword ? "pr-10" : "pr-3.5"} py-2.5 text-[0.9rem] outline-none box-border`}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setVisible(!visible)}
            aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            className="absolute right-3 top-1/2 -translate-y-1/2 bg-transparent border-none text-[var(--text-muted)] cursor-pointer text-sm p-0"
          >
            {visible ? "🙈" : "👁️"}
          </button>
        )}
      </div>
      {hint && <p className="text-[0.75rem] text-[var(--text-muted)] mt-1">{hint}</p>}
    </div>
  );
}
