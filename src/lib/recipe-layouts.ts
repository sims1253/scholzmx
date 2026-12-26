/** The recipe layouts on trial. The preview shows each under /recipes/in/<id>/. */
export const RECIPE_LAYOUTS = [
  { id: 'spread', name: 'Spread' },
  { id: 'clock', name: 'Clock' },
  { id: 'bench', name: 'Bench' },
] as const;

export type RecipeLayout = (typeof RECIPE_LAYOUTS)[number]['id'];
