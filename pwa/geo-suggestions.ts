import { COUNTRIES_COMPACT, STATES_COMPACT } from './geo-regions';

interface CountryRecord {
  isoCode: string;
  name: string;
  lower: string;
}

interface StateRecord {
  countryCode: string;
  isoCode: string;
  name: string;
  lower: string;
}

interface CityRecord {
  countryCode: string;
  stateCode: string;
  name: string;
  lower: string;
}

let cachedCountries: CountryRecord[] | null = null;
let cachedStates: StateRecord[] | null = null;
let cachedCitiesPromise: Promise<CityRecord[]> | null = null;

function getCountries(): CountryRecord[] {
  if (cachedCountries) return cachedCountries;
  cachedCountries = COUNTRIES_COMPACT.split('\n').map((line) => {
    const sep = line.indexOf('|');
    const isoCode = line.slice(0, sep);
    const name = line.slice(sep + 1);
    return { isoCode, name, lower: name.toLowerCase() };
  });
  return cachedCountries;
}

function getStates(): StateRecord[] {
  if (cachedStates) return cachedStates;
  cachedStates = STATES_COMPACT.split('\n').map((line) => {
    const first = line.indexOf('|');
    const second = line.indexOf('|', first + 1);
    const countryCode = line.slice(0, first);
    const isoCode = line.slice(first + 1, second);
    const name = line.slice(second + 1);
    return { countryCode, isoCode, name, lower: name.toLowerCase() };
  });
  return cachedStates;
}

function loadCities(): Promise<CityRecord[]> {
  if (cachedCitiesPromise) return cachedCitiesPromise;
  cachedCitiesPromise = import('./geo-cities').then(({ CITIES_COMPACT }) =>
    CITIES_COMPACT.split('\n').map((line) => {
      const first = line.indexOf('|');
      const second = line.indexOf('|', first + 1);
      const countryCode = line.slice(0, first);
      const stateCode = line.slice(first + 1, second);
      const name = line.slice(second + 1);
      return { countryCode, stateCode, name, lower: name.toLowerCase() };
    }),
  );
  return cachedCitiesPromise;
}

function resolveCountryCode(countryName?: string): string | undefined {
  const normalized = countryName?.trim().toLowerCase();
  if (!normalized) return undefined;
  const match = getCountries().find(
    (c) => c.lower === normalized || c.isoCode.toLowerCase() === normalized,
  );
  return match?.isoCode;
}

function resolveState(stateName?: string, countryCode?: string): StateRecord | undefined {
  const normalized = stateName?.trim().toLowerCase();
  if (!normalized) return undefined;
  return getStates().find(
    (s) =>
      (!countryCode || s.countryCode === countryCode) &&
      (s.lower === normalized || s.isoCode.toLowerCase() === normalized),
  );
}

function rankMatches<T extends { name: string; lower: string }>(
  items: readonly T[],
  query: string,
  limit: number,
): string[] {
  const q = query.trim().toLowerCase();
  const seen = new Set<string>();
  const prefix: string[] = [];
  const contains: string[] = [];

  for (const item of items) {
    if (seen.has(item.name)) continue;
    if (!q) {
      seen.add(item.name);
      prefix.push(item.name);
      if (prefix.length >= limit) break;
      continue;
    }
    if (item.lower.startsWith(q)) {
      seen.add(item.name);
      prefix.push(item.name);
    } else if (contains.length < limit && item.lower.includes(q)) {
      seen.add(item.name);
      contains.push(item.name);
    }
  }

  return prefix.length >= limit
    ? prefix.slice(0, limit)
    : [...prefix, ...contains].slice(0, limit);
}

export function getCountrySuggestions(query: string, limit = 12): string[] {
  return rankMatches(getCountries(), query, limit);
}

export function getStateSuggestions(query: string, countryName?: string, limit = 12): string[] {
  const countryCode = resolveCountryCode(countryName);
  const states = countryCode
    ? getStates().filter((s) => s.countryCode === countryCode)
    : getStates();
  return rankMatches(states, query, limit);
}

export async function getCitySuggestions(
  query: string,
  countryName?: string,
  stateName?: string,
  limit = 12,
): Promise<string[]> {
  const countryCode = resolveCountryCode(countryName);
  const state = resolveState(stateName, countryCode);
  const cities = await loadCities();

  let scoped = cities;
  if (state) {
    scoped = cities.filter(
      (c) => c.countryCode === state.countryCode && c.stateCode === state.isoCode,
    );
  } else if (countryCode) {
    scoped = cities.filter((c) => c.countryCode === countryCode);
  }

  return rankMatches(scoped, query, limit);
}
