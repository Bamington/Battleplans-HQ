/**
 * ProgressBar.tsx — How far through a countable job we are: "12/54 Items
 * Scanned" over a bar. For a flow's numbered steps, use StepProgress instead.
 */

export function ProgressBar({ value, total, label, busy = false }: {
  value: number;
  total: number;
  /** What's being counted, in the past tense: "Items Scanned". */
  label: string;
  /** Spin beside the count, so a pause doesn't look like it's stopped. */
  busy?: boolean;
}) {
  const done = Math.min(Math.max(0, value), total);
  const text = `${done.toLocaleString()}/${total.toLocaleString()} ${label}`;
  return (
    <div className="w-full flex flex-col gap-2">
      <p className="flex items-center justify-center gap-2 font-body text-sm text-white tabular-nums">
        {busy && <span aria-hidden="true" className="w-4 h-4 shrink-0 rounded-full border-2 border-neutral-700 border-t-primary-400 animate-spin" />}
        {text}
      </p>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-valuetext={text}
        className="w-full h-2.5 rounded-full bg-primary-900 overflow-hidden">
        <div className="h-full rounded-full bg-primary-600 transition-[width] duration-500 ease-out motion-reduce:transition-none"
          style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
    </div>
  );
}
