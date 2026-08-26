'use strict';

function toDate(value, fallback) {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value ?? fallback);
  if (Number.isNaN(date.getTime())) throw new RangeError(`Invalid date value: ${value}`);
  return date;
}

function exactAge(birthday, at) {
  let age = at.getFullYear() - birthday.getFullYear();
  const month = at.getMonth() - birthday.getMonth();
  if (month < 0 || (month === 0 && at.getDate() < birthday.getDate())) age--;
  return age;
}

export function createDateDomain(faker) {
  const api = {
    between(start, end) {
      const a = toDate(start, 0).getTime();
      const b = toDate(end ?? faker.now(), faker.now()).getTime();
      const low = Math.min(a, b);
      const high = Math.max(a, b);
      if (high === low) return new Date(low);
      return new Date(faker.random.int(low, high + 1));
    },
    past(options = 5, reference = undefined) {
      const years = typeof options === 'object' ? options.years ?? 5 : options;
      const ref = toDate(typeof options === 'object' ? (options.reference ?? faker.now()) : (reference ?? faker.now()), faker.now());
      const start = new Date(ref);
      start.setFullYear(ref.getFullYear() - Number(years));
      return api.between(start, ref);
    },
    future(options = 5, reference = undefined) {
      const years = typeof options === 'object' ? options.years ?? 5 : options;
      const ref = toDate(typeof options === 'object' ? (options.reference ?? faker.now()) : (reference ?? faker.now()), faker.now());
      const end = new Date(ref);
      end.setFullYear(ref.getFullYear() + Number(years));
      return api.between(ref, end);
    },
    recent(days = 7, reference = undefined) {
      const ref = toDate(reference ?? faker.now(), faker.now());
      return api.between(ref.getTime() - Number(days) * 86_400_000, ref);
    },
    soon(days = 7, reference = undefined) {
      const ref = toDate(reference ?? faker.now(), faker.now());
      return api.between(ref, ref.getTime() + Number(days) * 86_400_000);
    },
    birthday(options = 18, maybeMaxAge = 65) {
      const minAge = typeof options === 'object' ? options.minAge ?? 18 : options;
      const maxAge = typeof options === 'object' ? options.maxAge ?? 65 : maybeMaxAge;
      const reference = toDate(typeof options === 'object' ? (options.reference ?? faker.now()) : faker.now(), faker.now());
      const latest = new Date(reference);
      latest.setFullYear(reference.getFullYear() - Number(minAge));
      const earliest = new Date(reference);
      earliest.setFullYear(reference.getFullYear() - Number(maxAge) - 1);
      earliest.setDate(earliest.getDate() + 1);
      return api.between(earliest, latest);
    },
    age(birthday, at = undefined) { return exactAge(toDate(birthday), toDate(at ?? faker.now())); },
    time(options = {}) {
      const hour = String(faker.random.int(0, 24)).padStart(2, '0');
      const minute = String(faker.random.int(0, 60)).padStart(2, '0');
      const second = String(faker.random.int(0, 60)).padStart(2, '0');
      return options.seconds === false ? `${hour}:${minute}` : `${hour}:${minute}:${second}`;
    },
    timestamp(options = {}) { return (options.date || api.between(options.start || new Date(2000, 0, 1), options.end || faker.now())).getTime(); },
    iso(options = {}) { return (options.date || api.between(options.start || new Date(2000, 0, 1), options.end || faker.now())).toISOString(); },
  };
  return Object.freeze(api);
}

export default createDateDomain;
