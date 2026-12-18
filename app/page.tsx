import { HomeView } from "@/components/HomeView";
import { meta, repos, stats } from "@/lib/data";
import { TIERS } from "@/lib/taxonomy";

export default function Home() {
  const tierCounts = TIERS.map((t) => repos.filter((r) => r.tier === t.n).length);
  const lastArtex = repos
    .filter((r) => r.family === "artex")
    .map((r) => Number(r.id.split("-").pop()))
    .filter(Number.isFinite);

  return (
    <HomeView
      repos={repos}
      data={{
        total: stats.total,
        forks: stats.forks,
        stars: stats.stars,
        attributed: stats.attributed,
        attributedForks: stats.attributedForks,
        artexTotal: stats.artexTotal,
        artexForks: stats.artexForks,
        cairnTotal: stats.cairnTotal,
        lastId: String(lastArtex.length ? Math.max(...lastArtex) : 0).padStart(4, "0"),
        syncedAt: meta.syncedAt,
        tierCounts,
      }}
    />
  );
}
