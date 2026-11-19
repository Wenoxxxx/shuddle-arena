const roles = [
  { title: 'Players', summary: 'See open slots, reserve a court and get your booking confirmed.', items: ['Live court availability', 'Tournament entry', 'Results and rankings'] },
  { title: 'Organizers', summary: 'Open registration, build the draw and score matches as they happen.', items: ['Registrations and entries', 'Brackets and round robins', 'Live scoring'] },
  { title: 'Court owners', summary: 'Set court hours, follow bookings and see how your courts are doing.', items: ['Court hours and schedules', 'Staff accounts', 'Revenue reports'] },
];

export default function Services() {
  return (
    <section id="services" className="arena-roles">
      <div className="arena-container">
        <h2>One place for players, organizers and court owners.</h2>
        {/* The grid is drawn as a badminton court: boundary, column lines and doubles service line. */}
        <div className="arena-court">
          {roles.map(({ title, summary, items }) => (
            <article key={title} className="arena-role">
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
