import { TABS, hrefFor, type TabId } from "../routes.ts";

const ICONS: Record<TabId, string> = {
  "current-affairs": "M4 5h16v14H4zM8 9h8M8 13h8",
  "book-notes": "M12 6c-2-1.5-5-2-8-1.5V18c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V4.5C17 4 14 4.5 12 6zM12 6v13.5",
  "question-papers": "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  progress: "M5 19v-5M10 19V9M15 19v-8M20 19V5",
};

/** Four links: top tabs on desktop, a bottom bar with short labels on narrow screens. */
export function Nav({ active }: { active: TabId }) {
  return (
    <nav className="nav" aria-label="Main">
      <ul>
        {TABS.map((t) => (
          <li key={t.id}>
            <a href={hrefFor(t.id)} aria-current={t.id === active ? "page" : undefined}>
              <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d={ICONS[t.id]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="label-full">{t.label}</span>
              <span className="label-short" aria-hidden="true">{t.short}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
