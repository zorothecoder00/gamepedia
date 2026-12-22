import Image from "next/image";
import { shortGameName } from "@/lib/game-series";

/** Jaquette d'un jeu au format boîte ; le nom du jeu la remplace tant qu'elle manque. */
export default function GameCover({ name, src, className = "" }: { name: string; src: string | null; className?: string }) {
  return (
    <div className={`relative aspect-[4/5] overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] ${className}`}>
      {src ? (
        <Image src={src} alt={`Jaquette de ${name}`} fill sizes="200px" className="object-cover object-top" unoptimized />
      ) : (
        <div className="absolute inset-0 grid place-items-center p-2 text-center text-sm font-black text-[var(--text-secondary)]">
          {shortGameName(name)}
        </div>
      )}
    </div>
  );
}
