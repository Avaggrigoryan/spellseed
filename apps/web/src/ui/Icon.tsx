/** The few signs the interface needs, drawn with the same pen. Always next to words, never instead of them. */
const PATHS = {
  check: 'M4 13l5 5L20 6',
  cross: 'M5 5l14 14M19 5L5 19',
  chevron: 'M5 9l7 7 7-7',
  problem: 'M12 3L2.5 20.5h19zM12 10v5M12 17v1.6',
  note: 'M3 3h18v18H3zM12 11v6M12 7v1.6',
  file: 'M5 2.5h9l5 5v14H5zM14 2.5v5h5',
  search: 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13M15.5 15.5L21 21',
  undo: 'M4 9h11a5 5 0 010 10H8M8 4.5L3.5 9 8 13.5',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg class="icon" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path d={PATHS[name]} fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" />
    </svg>
  );
}
