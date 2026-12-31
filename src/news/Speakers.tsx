/** Two original characters, drawn for this app. Only the active speaker moves. */
export function Speakers({ active, moving }: { active: "Asha" | "Kabir" | null; moving: boolean }) {
  const on = (who: string) => `speaker${active === who ? " is-active" : ""}${active === who && moving ? " is-talking" : ""}`;
  return (
    <div className="speakers" aria-hidden="true">
      <figure className={on("Asha")}>
        <svg viewBox="0 0 140 140">
          <circle cx="70" cy="70" r="67" className="ring" />
          <path d="M30 72c0-34 18-50 40-50s40 16 40 50c0 18-8 28-14 32H44c-6-4-14-14-14-32z" fill="#33262a" />
          <circle cx="99" cy="32" r="16" fill="#33262a" />
          <path d="M33 126c0-20 14-28 37-28s37 8 37 28z" fill="#bd5227" />
          <rect x="61" y="88" width="18" height="18" rx="8" fill="#b9754a" />
          <ellipse cx="70" cy="66" rx="29" ry="32" fill="#c98454" />
          <path d="M41 58c6-18 20-22 30-21 14 1 25 8 28 22-14-3-22-8-27-14-7 8-18 12-31 13z" fill="#33262a" />
          <circle cx="59" cy="64" r="2.6" fill="#2a1d1a" /><circle cx="81" cy="64" r="2.6" fill="#2a1d1a" />
          <ellipse className="mouth" cx="70" cy="81" rx="5" ry="3.5" fill="#5d211c" />
        </svg>
        <figcaption>Asha</figcaption>
      </figure>
      <span className={`wave${moving ? " is-talking" : ""}`}><i /><i /><i /><i /><i /></span>
      <figure className={on("Kabir")}>
        <svg viewBox="0 0 140 140">
          <circle cx="70" cy="70" r="67" className="ring" />
          <path d="M31 126c0-20 15-28 39-28s39 8 39 28z" fill="#236b7a" />
          <rect x="61" y="88" width="18" height="18" rx="8" fill="#d2935f" />
          <ellipse cx="70" cy="65" rx="30" ry="33" fill="#e2a878" />
          <path d="M37 62c-3-28 14-42 34-42s36 14 32 42c-4-8-6-14-8-18-16 4-34 4-50 0-3 4-6 10-8 18z" fill="#22303a" />
          <g fill="none" stroke="#22303a" strokeWidth="2.2"><circle cx="58" cy="65" r="8.5" /><circle cx="82" cy="65" r="8.5" /><path d="M66.5 65h7" /></g>
          <circle cx="58" cy="65" r="2.4" fill="#22303a" /><circle cx="82" cy="65" r="2.4" fill="#22303a" />
          <ellipse className="mouth" cx="70" cy="83" rx="6" ry="2" fill="#5d211c" />
        </svg>
        <figcaption>Kabir</figcaption>
      </figure>
    </div>
  );
}
