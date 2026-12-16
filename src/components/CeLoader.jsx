/** 3-tier loader (CE Empire v15): easy | medium | hard */
export default function CeLoader({ tier = 'medium', label }) {
  return (
    <div className="ce-ld-wrap" role="status" aria-live="polite">
      <span className={`ce-ld ce-ld-${tier}`}>{tier === 'hard' && <i className="ce-ld-dot" />}</span>
      {label ? <span>{label}</span> : null}
    </div>
  );
}
