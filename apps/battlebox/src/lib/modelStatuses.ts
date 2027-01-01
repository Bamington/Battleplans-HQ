import type { ModelStatus } from '../hooks/useCollection';

/** Every painting stage in order, as the user sees it ('None' is Unpainted). */
export const MODEL_STATUSES: { value: ModelStatus; label: string }[] = [
  { value: 'None',              label: 'Unpainted' },
  { value: 'Assembled',         label: 'Assembled' },
  { value: 'Primed',            label: 'Primed' },
  { value: 'Partially Painted', label: 'Partially Painted' },
  { value: 'Painted',           label: 'Painted' },
];

export const statusLabel = (s: ModelStatus | null) => MODEL_STATUSES.find(o => o.value === (s ?? 'None'))!.label;
