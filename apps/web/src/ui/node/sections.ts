// Sections of the Node workspace and their addresses: `#node`, `#node/<section>`.
export const NODE_HASH = "#node";

export type NodeSection = "machines" | "network" | "points" | "contribute";

/** 24 px outline icons: two stacked machines, linked places, a four-point star, a speech bubble. */
export const SECTIONS: readonly { id: NodeSection; icon: string }[] = [
  { id: "machines", icon: "M4 4h16v7H4zM4 13h16v7H4zM8 7.5h.01M8 16.5h.01M12 7.5h5M12 16.5h5" },
  {
    id: "network",
    icon: "M12 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM11 8l-5 8M13 8l5 8M7 18h10",
  },
  { id: "points", icon: "M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z" },
  { id: "contribute", icon: "M4 5h16v11H11l-4 4v-4H4zM8 9h8M8 12h5" },
];

/** The section an address names; null when it is not a Node address. */
export function nodeSection(hash: string): NodeSection | null {
  if (hash === NODE_HASH) return "machines";
  if (!hash.startsWith(`${NODE_HASH}/`)) return null;
  const id = hash.slice(NODE_HASH.length + 1);
  return SECTIONS.find((s) => s.id === id)?.id ?? "machines";
}
