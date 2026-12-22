"use client";
import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import PayoutMethodList, { type PaymentCoordinates } from "@/app/components/PayoutMethodList";
import { useApi } from "@/hooks/useApi";
import { useMutation } from "@/hooks/useMutation";
import {
  formatMoney, PAYMENT_METHOD_FIELDS, PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type PaymentMethodType,
} from "../../wagers/wager-ui";

interface Deposit {
  id: string; playerId: string; amount: number; methodType: PaymentMethodType;
  reference: string | null; proofUrl: string | null; confirmedAt: string | null; createdAt: string;
  player: { pseudo: string; payoutMethods: PaymentCoordinates[] };
  wager: { id: string; title: string; currency: string };
}
interface Queue {
  deposits: Deposit[];
  refunds: Deposit[];
  payouts: { id: string; title: string; currency: string; amount: number; winner: Deposit["player"] | null }[];
  openDisputes: number;
}
interface Account extends PaymentCoordinates { instructions: string | null; isActive: boolean }

const card = "bg-[var(--bg-card)] border border-[var(--border)] rounded-xl p-4";
const primary = "px-3.5 py-1.5 rounded-lg border-none text-[0.8rem] font-semibold cursor-pointer bg-[var(--accent-green)] text-black disabled:opacity-50";
const secondary = "px-3.5 py-1.5 rounded-lg text-[0.8rem] font-semibold cursor-pointer bg-transparent border border-[var(--border)] text-[var(--text-secondary)] disabled:opacity-50";
const inputCls = "bg-[var(--bg-primary)] border border-[var(--border)] focus:border-[var(--accent-green)] rounded-lg text-[var(--text-primary)] px-3 py-2 text-[0.85rem] outline-none";

// L'accès est réservé au staff par proxy.ts
export default function AdminWagersPage() {
  const { data: queue, loading, refetch } = useApi<Queue>("/api/admin/wagers");

  return (
    <div className="max-w-[920px] mx-auto px-6 py-8">
      <h1 className="text-[2rem] font-black text-[var(--text-primary)] mb-2">Paris</h1>
      <p className="text-[0.95rem] text-[var(--text-secondary)] mb-8">
        Dépôts à vérifier, remboursements et gains à verser.{" "}
        <Link href="/admin/disputes" className="text-[var(--accent-green)]">
          Litiges à trancher : {queue?.openDisputes ?? "…"}
        </Link>
      </p>

      {loading && !queue ? (
        <p className="text-[var(--text-muted)]">Chargement...</p>
      ) : queue && (
        <>
          <Section title="Dépôts à vérifier" count={queue.deposits.length}>
            {queue.deposits.map((d) => <DepositRow key={d.id} deposit={d} onDone={refetch} />)}
          </Section>
          <Section title="Mises à rembourser" count={queue.refunds.length}>
            {queue.refunds.map((d) => <DepositRow key={d.id} deposit={d} refund onDone={refetch} />)}
          </Section>
          <Section title="Gains à verser" count={queue.payouts.length}>
            {queue.payouts.map((p) => (
              <div key={p.id} className={`${card} flex flex-col gap-3`}>
                <div className="text-[0.9rem] text-[var(--text-primary)]">
                  <strong>{formatMoney(p.amount, p.currency)}</strong> à {p.winner?.pseudo} — {p.title}
                </div>
                <PayoutMethodList methods={p.winner?.payoutMethods ?? []} empty="Ce joueur n'a enregistré aucun moyen de réception." />
                <Link href={`/wagers/${p.id}`} className={`${primary} self-start no-underline`}>Enregistrer le versement</Link>
              </div>
            ))}
          </Section>
        </>
      )}

      <PaymentAccounts />
    </div>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="font-bold text-[1.1rem] text-[var(--text-primary)] mb-3">{title} ({count})</h2>
      {count === 0 ? <p className="text-sm text-[var(--text-muted)]">Rien à traiter.</p> : <div className="flex flex-col gap-3">{children}</div>}
    </section>
  );
}

function DepositRow({ deposit: d, refund = false, onDone }: { deposit: Deposit; refund?: boolean; onDone: () => void }) {
  const confirm = useMutation(`/api/wagers/${d.wager.id}/deposit/confirm`, "POST", undefined, "Dépôt confirmé.");
  const process = useMutation(`/api/admin/wager-deposits/${d.id}`, "POST", undefined, "Dépôt mis à jour.");
  const busy = confirm.loading || process.loading;

  const run = async (question: string, action: () => Promise<unknown>) => {
    if (window.confirm(question) && await action()) onDone();
  };
  const amount = formatMoney(d.amount, d.wager.currency);

  return (
    <div className={`${card} flex flex-col gap-3`}>
      <div className="text-[0.9rem] text-[var(--text-primary)]">
        <strong>{amount}</strong> — {d.player.pseudo} —{" "}
        <Link href={`/wagers/${d.wager.id}`} className="text-[var(--accent-green)]">{d.wager.title}</Link>
      </div>
      <div className="text-[0.8rem] text-[var(--text-secondary)]">
        {PAYMENT_METHOD_LABELS[d.methodType]} · Référence : {d.reference ?? "non fournie"} ·{" "}
        {d.proofUrl ? <a href={d.proofUrl} target="_blank" rel="noopener noreferrer" className="text-[var(--accent-green)]">Voir la preuve</a> : "Aucune preuve"}
        {refund && (d.confirmedAt ? " · Reçu et confirmé" : " · Jamais confirmé : vérifiez qu'il a bien été reçu")}
      </div>
      {refund && <PayoutMethodList methods={d.player.payoutMethods} empty="Ce joueur n'a enregistré aucun moyen de réception." />}
      <div className="flex gap-2 flex-wrap">
        {refund ? (
          <button disabled={busy} className={primary} onClick={() => run(`Avez-vous bien renvoyé ${amount} à ${d.player.pseudo} ?`, () => process.mutate({ action: "REFUNDED" }))}>
            Remboursement effectué
          </button>
        ) : (
          <button disabled={busy} className={primary} onClick={() => run(`Avez-vous bien reçu ${amount} de ${d.player.pseudo} ?`, () => confirm.mutate({ playerId: d.playerId }))}>
            Confirmer la réception
          </button>
        )}
        {!d.confirmedAt && (
          <button disabled={busy} className={secondary} onClick={() => run(`Déclarer ce dépôt comme jamais reçu ? Le score de confiance de ${d.player.pseudo} baissera.`, () => process.mutate({ action: "REJECTED" }))}>
            Jamais reçu
          </button>
        )}
      </div>
    </div>
  );
}

function PaymentAccounts() {
  const { data: accounts, refetch } = useApi<Account[]>("/api/admin/payment-accounts");
  const [type, setType] = useState<PaymentMethodType>("MOBILE_MONEY");
  const [label, setLabel] = useState("");
  const [instructions, setInstructions] = useState("");
  const [details, setDetails] = useState<Record<string, string>>({});
  const create = useMutation("/api/admin/payment-accounts", "POST", undefined, "Compte ajouté.");

  const submit = async () => {
    const filled = Object.fromEntries(
      PAYMENT_METHOD_FIELDS[type].map((f) => [f.key, details[f.key]?.trim() ?? ""]).filter(([, v]) => v),
    );
    if (!label.trim() || Object.keys(filled).length === 0) return toast.error("Libellé et coordonnées requis.");
    if (await create.mutate({ type, label: label.trim(), details: filled, instructions: instructions.trim() || undefined })) {
      setLabel(""); setInstructions(""); setDetails({});
      refetch();
    }
  };
  const toggle = async (a: Account) => {
    const res = await fetch(`/api/admin/payment-accounts/${a.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: !a.isActive }),
    });
    if (res.ok) refetch();
    else toast.error("La modification a échoué.");
  };

  return (
    <section>
      <h2 className="font-bold text-[1.1rem] text-[var(--text-primary)] mb-1">Comptes de dépôt</h2>
      <p className="text-sm text-[var(--text-muted)] mb-3">Les comptes actifs sont montrés aux joueurs qui doivent déposer leur mise.</p>
      <div className="flex flex-col gap-3 mb-4">
        {(accounts ?? []).map((a) => (
          <div key={a.id} className={`${card} ${a.isActive ? "" : "opacity-50"}`}>
            <PayoutMethodList methods={[a]} empty="" />
            {a.instructions && <p className="text-[0.8rem] text-[var(--text-muted)] mt-2">{a.instructions}</p>}
            <button onClick={() => toggle(a)} className={`${secondary} mt-3`}>{a.isActive ? "Désactiver" : "Activer"}</button>
          </div>
        ))}
      </div>
      <div className={`${card} grid gap-3 sm:grid-cols-2`}>
        <select aria-label="Type de compte" value={type} onChange={(e) => { setType(e.target.value as PaymentMethodType); setDetails({}); }} className={inputCls}>
          {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
        </select>
        <input aria-label="Libellé" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Libellé (ex. Moov Money GamePedia)" className={inputCls} />
        {PAYMENT_METHOD_FIELDS[type].map((f) => (
          <input key={f.key} aria-label={f.label} value={details[f.key] ?? ""} onChange={(e) => setDetails({ ...details, [f.key]: e.target.value })} placeholder={f.label} className={inputCls} />
        ))}
        <input aria-label="Consignes" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Consignes (optionnel)" className={inputCls} />
        <button onClick={submit} disabled={create.loading} className={`${primary} justify-self-start`}>Ajouter le compte</button>
      </div>
    </section>
  );
}
