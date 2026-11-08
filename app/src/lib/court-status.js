/** Court statuses that accept bookings; mirrors the server's bookable set. */
export const bookableCourtStatuses = ['available', 'booked'];

export const isBookableCourt = court => bookableCourtStatuses.includes(court.status);

export const clockMinutes = clock => {
  const [hour, minute] = clock.split(':').map(Number);
  return hour * 60 + minute;
};

/** Whether the court is open for the whole hour starting at `hour` (court hours default to 08:00–22:00). */
export const courtOpenAt = (court, hour) => hour * 60 >= clockMinutes(court.openTime ?? '08:00')
  && (hour + 1) * 60 <= clockMinutes(court.closeTime ?? '22:00');
