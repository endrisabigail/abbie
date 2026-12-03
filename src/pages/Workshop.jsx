import { useMemo, useState } from "react";
import PostCard from "../components/PostCard.jsx";
import useReveal from "../components/useReveal.js";
import { posts } from "../data/posts.js";
import { asset } from "../data/site.js";
import "./Workshop.css";

const TILES = [
  ["01-bear-habitat", "Koda bear habitat"],
  ["03-sunset-orchard", "Hearth sunset orchard"],
  ["02-frog-habitat", "Koda frog habitat"],
  ["08-coral-reef", "Hearth coral reef"],
  ["06-fox-habitat", "Koda fox habitat"],
  ["10-bunny-habitat-night", "Koda bunny habitat at night"],
  ["05-glowwood", "Hearth glowwood"],
  ["03-bunny-habitat", "Koda bunny habitat"],
  ["05-koala-habitat", "Koda koala habitat"],
  ["09-lily-pond", "Hearth lily pond"],
  ["08-fox-habitat-night", "Koda fox habitat at night"],
  ["04-panda-habitat", "Koda panda habitat"],
];

function HabitatStrip() {
  const row = [...TILES, ...TILES];
  return (
    <div className="habitat-strip" aria-hidden="true">
      <div className="habitat-track">
        {row.map(([f], i) => (
          <img key={i} src={asset(`img/process/tile-${f}.webp`)} alt="" loading="lazy" style={{ "--r": `${i % 2 ? 2.5 : -2.5}deg` }} />
        ))}
      </div>
    </div>
  );
}

export default function Workshop() {
  useReveal();
  const projects = useMemo(() => ["All", ...new Set(posts.map((p) => p.project).filter(Boolean))], []);
  const [filter, setFilter] = useState("All");
  const shown = filter === "All" ? posts : posts.filter((p) => p.project === filter);

  return (
    <div className="workshop">
      <header className="workshop-banner">
        <div className="wrap">
          <p className="kicker">Process</p>
          <h1 className="section-title">
            How I <em>build</em>
          </h1>
          <p className="workshop-sub">Write-ups on how I designed, sculpted, and coded my projects.</p>
          <div className="filter-row" role="tablist" aria-label="Filter by project">
            {projects.map((p) => (
              <button key={p} role="tab" aria-selected={filter === p} className={`filter-btn ${filter === p ? "active" : ""}`} onClick={() => setFilter(p)}>
                {p}
              </button>
            ))}
          </div>
        </div>
        <HabitatStrip />
      </header>
      <div className="wrap">
        <div className="post-grid workshop-grid">
          {shown.map((p) => (
            <div className="reveal in" key={p.slug}>
              <PostCard post={p} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
