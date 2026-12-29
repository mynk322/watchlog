import type { ReactNode } from "react";
import type { PersonalizedShelf, PersonalizedShelfItem } from "@/lib/personalized-shelves";

export function PersonalizedShelves({ shelves, renderItem }: {
  shelves: PersonalizedShelf[];
  renderItem: (item: PersonalizedShelfItem) => ReactNode;
}) {
  return shelves.map(({ id, eyebrow, title, subtitle, items }) => (
    <section key={id} id={id} className="recommendations-section" aria-labelledby={`${id}-title`}>
      <div className="section-title">
        <div className="min-w-0 wrap-anywhere">
          <p className="eyebrow">{eyebrow}</p>
          <h2 id={`${id}-title`}>{title}<span className="section-dot">.</span></h2>
        </div>
      </div>
      <p className="discovery-shelf-summary wrap-anywhere">{subtitle}</p>
      <div className="movie-shelf">{items.map(renderItem)}</div>
    </section>
  ));
}
