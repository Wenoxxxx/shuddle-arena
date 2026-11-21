import { Link } from 'react-router-dom';

const roles = [
  { title: 'Players', summary: 'See open slots, reserve a court and get your booking confirmed.', items: ['Live court availability', 'Tournament entry', 'Results and rankings'] },
  { title: 'Organizers', summary: 'Open registration, build the draw and score matches as they happen.', items: ['Registrations and entries', 'Brackets and round robins', 'Live scoring'] },
  { title: 'Court owners', summary: 'Set court hours, follow bookings and see how your courts are doing.', items: ['Court hours and schedules', 'Staff accounts', 'Revenue reports'] },
];

// Feeds the spotlight position and tilt angles to CSS; mouse only, so touch scrolling never tilts a card.
function track(event) {
  if (event.pointerType !== 'mouse') return;
  const card = event.currentTarget;
  const box = card.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width;
  const y = (event.clientY - box.top) / box.height;
  card.style.setProperty('--x', `${x * 100}%`);
  card.style.setProperty('--y', `${y * 100}%`);
  card.style.setProperty('--rx', `${(0.5 - y) * 6}deg`);
  card.style.setProperty('--ry', `${(x - 0.5) * 6}deg`);
}

function settle(event) {
  event.currentTarget.style.setProperty('--rx', '0deg');
  event.currentTarget.style.setProperty('--ry', '0deg');
}

export default function Services() {
  return (
    <section id="services" className="arena-roles" data-nav-tone="dark">
      <div className="arena-container">
        <h2>Made for everyone on court.</h2>
        <div className="arena-role-grid">
          {roles.map(({ title, summary, items }, index) => (
            // The article carries the scroll reveal; the inner card carries hover tilt, so their transforms never fight.
            <article key={title} className="arena-role">
              <div className="arena-role-card" onPointerMove={track} onPointerLeave={settle}>
                <span className="arena-role-num" aria-hidden="true">0{index + 1}</span>
                <h3>{title}</h3>
                <p>{summary}</p>
                <ul>{items.map((item, i) => <li key={item} style={{ '--i': i }}>{item}</li>)}</ul>
                <Link to="/auth/signup" className="arena-role-link">
                  Get started<span className="sr-only"> as {title.toLowerCase()}</span>
                  <span aria-hidden="true" className="arena-role-arrow">→</span>
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
