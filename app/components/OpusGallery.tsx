import Link from "next/link";
import GameCover from "./GameCover";
import { shortGameName } from "@/lib/game-series";
import type { Opus } from "@/lib/games";

/** Les opus d'une série, en jaquettes. `basePath` : /games ou /rankings. */
export default function OpusGallery({ opuses, basePath }: { opuses: Opus[]; basePath: "/games" | "/rankings" }) {
  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(130px,1fr))]">
      {opuses.map((o) => (
        <Link key={o.slug} href={`${basePath}/${o.slug}`} className="group no-underline">
          <GameCover
            name={o.name}
            src={o.coverImage}
            className="transition-all duration-200 group-hover:-translate-y-1 group-hover:border-[var(--accent-gold)] group-hover:shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
          />
          <div className="mt-2 font-bold text-sm text-[var(--text-primary)]">{shortGameName(o.name)}</div>
          <div className="text-[0.75rem] text-[var(--text-muted)]">
            {o.tournamentCount} tournoi{o.tournamentCount > 1 ? "s" : ""}
          </div>
        </Link>
      ))}
    </div>
  );
}
