export function StudioSlider({
  id,
  min = 0,
  max = 100,
  step = 1,
  value,
  onChange,
  'aria-label': ariaLabel,
  'aria-valuetext': ariaValueText,
  className = '',
}) {
  const minNum = Number(min);
  const maxNum = Number(max);
  const valNum = Number(value);
  const pct = ((valNum - minNum) / Math.max(1e-6, maxNum - minNum)) * 100;
  const clampedPct = Math.max(0, Math.min(100, pct));

  return (
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={onChange}
      aria-label={ariaLabel}
      aria-valuetext={ariaValueText}
      className={`studio-slider ${className}`.trim()}
      style={{ '--slider-progress': `${clampedPct}%` }}
    />
  );
}
