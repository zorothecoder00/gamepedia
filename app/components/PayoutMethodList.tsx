import { PAYMENT_METHOD_FIELDS, PAYMENT_METHOD_LABELS, type PaymentMethodType } from "../wagers/wager-ui";

export interface PaymentCoordinates {
  id: string; type: PaymentMethodType; label: string; details: Record<string, unknown>;
}

/** Coordonnées de paiement (compte de dépôt, ou compte où payer un joueur). */
export default function PayoutMethodList({ methods, empty }: { methods: PaymentCoordinates[]; empty: string }) {
  if (methods.length === 0) return <p className="text-[0.82rem] text-[var(--accent-gold)]">{empty}</p>;
  return (
    <div className="flex flex-col gap-2">
      {methods.map((m) => (
        <div key={m.id} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg p-3 text-[0.8rem]">
          <div className="font-semibold text-[var(--text-primary)]">
            {m.label} <span className="font-normal text-[var(--text-muted)]">· {PAYMENT_METHOD_LABELS[m.type]}</span>
          </div>
          {Object.entries(m.details).map(([k, v]) => (
            <div key={k} className="text-[var(--text-secondary)]">
              {PAYMENT_METHOD_FIELDS[m.type].find((f) => f.key === k)?.label ?? k} : {String(v)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
