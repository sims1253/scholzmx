/**
 * A recipe as a run of stages, ready to set on a page: what goes into each, what to do,
 * when it starts and how long it takes. The layouts under src/components/recipe/ differ
 * only in where they put these things.
 */
import {
  formatDuration,
  formatStepTime,
  layOut,
  startTimes,
  timing,
  type RecipeEquipment,
  type RecipeIngredient,
  type RecipeMeanwhile,
  type RecipeStep,
} from './recipe';

export interface StageInput {
  /** Set when the input comes from the shelf, not from an earlier stage. */
  ingredient?: RecipeIngredient;
  text: string;
}

export interface Stage {
  /** The step's id, or "ready" for the stage that collects tools and prep. */
  id: string;
  title: string;
  detail?: string;
  inputs: StageInput[];
  /** Minutes from the moment you begin. */
  startsAt: number;
  /** At its longest; 0 when the step is not timed. */
  minutes: number;
  time: string;
  heat?: string;
  /** Hands-off time. */
  wait: boolean;
  meanwhile: string[];
}

export interface RecipeSource {
  ingredients?: RecipeIngredient[];
  steps?: RecipeStep[];
  meanwhile?: RecipeMeanwhile[];
  prepMinutes?: number;
  equipment?: RecipeEquipment[];
}

export function planRecipe(source: RecipeSource) {
  const { ingredients = [], steps = [], meanwhile = [], prepMinutes = 0, equipment = [] } = source;
  const starts = startTimes(steps, prepMinutes);
  const { active, total } = timing(steps, prepMinutes);
  const ingredientById = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]));
  const stepById = new Map(steps.map((step) => [step.id, step]));
  const prepWork = ingredients.filter((ingredient) => ingredient.prep);

  const stages: Stage[] = steps.map((step) => ({
    id: step.id,
    title: step.do,
    detail: step.detail,
    inputs: step.uses.map((id) => {
      const ingredient = ingredientById.get(id);
      if (ingredient) return { ingredient, text: ingredient.name };
      return { text: stepById.get(id)?.result ?? '' };
    }),
    startsAt: starts.get(step.id) ?? 0,
    minutes: Array.isArray(step.minutes) ? step.minutes[1] : (step.minutes ?? 0),
    time: formatStepTime(step.minutes),
    heat: step.heat,
    wait: step.wait ?? false,
    meanwhile: meanwhile.filter((task) => task.during === step.id).map((task) => task.do),
  }));
  if (prepWork.length > 0 || equipment.length > 0) {
    stages.unshift({
      id: 'ready',
      title: 'Get ready',
      inputs: [],
      startsAt: 0,
      minutes: prepMinutes,
      time: formatStepTime(prepMinutes || undefined),
      wait: false,
      meanwhile: [],
    });
  }

  // Only say what the data supports: no "0 minutes of work" when steps aren't timed.
  const work = formatDuration(active);
  const timeSentence =
    active > 0 && total > active
      ? `${work.charAt(0).toUpperCase()}${work.slice(1)} of work, ready in ${formatDuration(total)}.`
      : total > 0
        ? `Ready in ${formatDuration(total)}.`
        : '';

  return {
    stages,
    /** In the order they go in. */
    ingredients: layOut(ingredients, steps).rows,
    prepWork,
    equipment,
    total,
    timeSentence,
  };
}

export type RecipePlan = ReturnType<typeof planRecipe>;
