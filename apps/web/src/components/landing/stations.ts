/**
 * Zero-dependency station copy shared between the static reduced-motion fallback
 * on `/` and the lazy-loaded 3D `WorldStage`.
 */

export type Station = {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  accent: string;
};

export const STATIONS: Station[] = [
  {
    id: "cockpit",
    eyebrow: "Command",
    title: "One glass cockpit for the whole agency.",
    body: "Clients, pipeline, tasks, and live activity — sparse ops density, progressive disclosure, no widget walls.",
    accent: "#89dceb",
  },
  {
    id: "scanner",
    eyebrow: "Local Agent",
    title: "Crawl any site. On your metal. Zero per-page bills.",
    body: "Local crawler daemon with optional browser rendering. Artifacts stay on your hardware while findings stream to your workspace in real time.",
    accent: "#74c7ec",
  },
  {
    id: "crm",
    eyebrow: "Dual CRM",
    title: "Agency book and Client book. Same primitive.",
    body: "Conversations, opportunities, and automations — cleanly partitioned by workspace so prospect sales and client delivery never collide.",
    accent: "#cba6f7",
  },
  {
    id: "surfaces",
    eyebrow: "Every surface",
    title: "Web. Desktop. Terminal. Phone. Equal.",
    body: "One workspace protocol across browser cockpit, desktop agent companion, terminal operator workflows, and mobile approvals.",
    accent: "#94e2d5",
  },
  {
    id: "portal",
    eyebrow: "Client portal",
    title: "Your brand. Their dashboard. Outside your org.",
    body: "Client contacts sign in separately from your agency team. Shared findings, health trends, and approvals — strictly permission-scoped.",
    accent: "#f2cdcd",
  },
];
