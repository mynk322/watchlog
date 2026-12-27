import type { TasteMatchChip } from "@/lib/taste-match";

export function TasteMatchNote({ headline, chips }: { headline: string; chips: TasteMatchChip[] }) {
  return <div className="taste-match-note">
    <p>{headline}</p>
    {chips.length > 0 && <ul className="taste-match-chips" role="list">{chips.map(chip => <li key={chip.label}>{chip.label}</li>)}</ul>}
  </div>;
}
