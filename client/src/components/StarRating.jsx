export function StarDisplay({ rating = 0, count }) {
  const rounded = Math.round((rating || 0) * 10) / 10;
  return (
    <span className="star-display" aria-label={`Rated ${rounded} out of 5`}>
      <span className="stars-row" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((star) => (
          <span key={star} className={star <= Math.round(rounded) ? 'star filled' : 'star'}>
            ★
          </span>
        ))}
      </span>
      <span className="star-score">
        {rounded > 0 ? rounded.toFixed(1) : 'No ratings'}
        {typeof count === 'number' && count > 0 ? ` (${count})` : ''}
      </span>
    </span>
  );
}

export function StarInput({ value, onChange }) {
  return (
    <div className="star-input" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          className={`star-btn ${star <= value ? 'filled' : ''}`}
          onClick={() => onChange(star)}
          aria-label={`${star} star${star === 1 ? '' : 's'}`}
          aria-checked={value === star}
          role="radio"
        >
          ★
        </button>
      ))}
    </div>
  );
}
