export function EventPerformanceChart({ events }) {
  if (!events || events.length === 0) {
    return <p className="muted">No event data available yet.</p>;
  }

  const slice = events.slice(0, 8);
  const maxVal = Math.max(1, ...slice.map((e) => Math.max(e.capacity, e.registered)));

  return (
    <div className="chart-block">
      <div className="chart-legend">
        <span><i className="legend-dot dot-capacity" /> Capacity</span>
        <span><i className="legend-dot dot-registered" /> Registered</span>
        <span><i className="legend-dot dot-checkedin" /> Checked In</span>
      </div>
      <div className="bar-chart">
        {slice.map((ev) => {
          const capPct = Math.round((ev.capacity / maxVal) * 100);
          const regPct = Math.round((ev.registered / maxVal) * 100);
          const chkPct = Math.round((ev.checkedIn / maxVal) * 100);
          return (
            <div className="bar-row" key={ev._id}>
              <div className="bar-label" title={ev.title}>
                <strong>{ev.title}</strong>
                <span className="muted">
                  {ev.registered}/{ev.capacity} reg · {ev.checkedIn} in
                </span>
              </div>
              <div className="bar-tracks">
                <div className="bar-track" title={`Capacity: ${ev.capacity}`}>
                  <div className="bar-fill fill-capacity" style={{ width: `${capPct}%` }} />
                </div>
                <div className="bar-track" title={`Registered: ${ev.registered}`}>
                  <div className="bar-fill fill-registered" style={{ width: `${regPct}%` }} />
                </div>
                <div className="bar-track" title={`Checked In: ${ev.checkedIn}`}>
                  <div className="bar-fill fill-checkedin" style={{ width: `${chkPct}%` }} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CategoryBreakdownChart({ categories }) {
  if (!categories || categories.length === 0) {
    return <p className="muted">No category statistics yet.</p>;
  }
  const maxReg = Math.max(1, ...categories.map((c) => c.registrations));

  return (
    <div className="category-bars">
      {categories.map((cat) => {
        const width = Math.round((cat.registrations / maxReg) * 100);
        return (
          <div className="cat-bar-row" key={cat.category}>
            <div className="cat-bar-meta">
              <span>{cat.category}</span>
              <span className="muted">
                {cat.events} {cat.events === 1 ? 'event' : 'events'} · {cat.registrations} reg · {cat.checkedIn} checked in
              </span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${width}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
