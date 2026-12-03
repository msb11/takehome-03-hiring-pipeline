import { STAGE_LABELS, STAGE_STYLES } from '../lib/stages.js';

export default function StageBadge({ stage }) {
  const style = STAGE_STYLES[stage] || STAGE_STYLES.APPLIED;
  const label = STAGE_LABELS[stage] || stage;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${style.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}