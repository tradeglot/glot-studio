// Sections of the Broker workspace demo and their addresses: `#broker`, `#broker/<section>`.
export const BROKER_HASH = "#broker";

export type BrokerSection =
  "overview" | "clients" | "risk" | "products" | "integrations" | "reports" | "profile";

/** 24 px outline icons: home, people, warning, box, plug, page, badge. */
export const SECTIONS: readonly { id: BrokerSection; icon: string }[] = [
  { id: "overview", icon: "M4 11l8-7 8 7v9h-6v-6h-4v6H4z" },
  {
    id: "clients",
    icon: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 3-5 6-5s6 2 6 5M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 5",
  },
  { id: "risk", icon: "M12 4l9 16H3zM12 10v4M12 17h.01" },
  { id: "products", icon: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" },
  { id: "integrations", icon: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4" },
  { id: "reports", icon: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6" },
  { id: "profile", icon: "M4 21V8l8-5 8 5v13zM9 21v-6h6v6M9 10h.01M15 10h.01" },
];

/** The section an address names; null when it is not a Broker address. */
export function brokerSection(hash: string): BrokerSection | null {
  if (hash === BROKER_HASH) return "overview";
  if (!hash.startsWith(`${BROKER_HASH}/`)) return null;
  const id = hash.slice(BROKER_HASH.length + 1);
  return SECTIONS.find((s) => s.id === id)?.id ?? "overview";
}
