const roles = [
  { title: 'Players', summary: 'See open slots, reserve a court and get your booking confirmed.', items: ['Live court availability', 'Tournament entry', 'Results and rankings'] },
  { title: 'Organizers', summary: 'Open registration, build the draw and score matches as they happen.', items: ['Registrations and entries', 'Brackets and round robins', 'Live scoring'] },
  { title: 'Court owners', summary: 'Set court hours, follow bookings and see how your courts are doing.', items: ['Court hours and schedules', 'Staff accounts', 'Revenue reports'] },
];

export default function Services() {
  return (
    <section id="services" className="arena-roles" data-nav-tone="dark">
      <div className="arena-container">
        <h2>Made for everyone on court.</h2>
        <div className="arena-role-grid">
          {roles.map(({ title, summary, items }, index) => (
            <article key={title} className="arena-role">
              <span className="arena-role-num" aria-hidden="true">0{index + 1}</span>
              <h3>{title}</h3>
              <p>{summary}</p>
              <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
