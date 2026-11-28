import { createRequire } from 'node:module';
import { fail } from '../utils/http.js';

// The published package ships ESM entry points without JSON import attributes,
// so Node cannot import them directly. Its MIT-licensed PSA dataset is still
// the source of truth; read the pinned snapshot instead of copying it.
const require = createRequire(import.meta.url);
const DATA_VERSION = '2025-2Q';
const dataPath = name => require.resolve(`@jobuntux/psgc/data/${DATA_VERSION}/${name}.json`);

const regions = require(dataPath('regions'));
const provinces = require(dataPath('provinces'));
const muncities = require(dataPath('muncities'));
const barangays = require(dataPath('barangays'));

const byCode = (items, field) => new Map(items.filter(item => item[field]).map(item => [item[field], item]));
const regionsByCode = byCode(regions, 'regCode');
const provincesByCode = byCode(provinces, 'provCode');
const muncitiesByCode = byCode(muncities, 'munCityCode');
const barangaysByCode = byCode(barangays, 'brgyCode');

const sorted = items => [...items].sort((left, right) => left.name.localeCompare(right.name, 'en'));

export function listRegionOptions() {
  return sorted(regions.map(region => ({ code: region.regCode, name: region.regionName })));
}

export function listProvinceOptions(regionCode) {
  return sorted(provinces
    .filter(province => province.regCode === regionCode && province.provCode)
    .map(province => ({ code: province.provCode, name: province.provName })));
}

export function listCityOptions(provinceCode) {
  return sorted(muncities
    .filter(city => city.provCode === provinceCode)
    .map(city => ({ code: city.munCityCode, name: city.munCityName })));
}

export function listBarangayOptions(cityCode) {
  return sorted(barangays
    .filter(barangay => barangay.munCityCode === cityCode)
    .map(barangay => ({ code: barangay.brgyCode, name: barangay.brgyName })));
}

/**
 * Resolve a full PSGC selection to canonical names. Names sent by the client
 * are ignored so stored addresses can only come from the official dataset.
 */
export function normalizeAddress(input) {
  const regionCode = String(input?.regionCode ?? '').trim();
  const provinceCode = String(input?.provinceCode ?? '').trim();
  const cityCode = String(input?.cityCode ?? '').trim();
  const barangayCode = String(input?.barangayCode ?? '').trim();

  const region = regionsByCode.get(regionCode);
  if (!region) fail(422, 'INVALID_ADDRESS', 'Select a valid region');
  const province = provincesByCode.get(provinceCode);
  if (!province || province.regCode !== regionCode) fail(422, 'INVALID_ADDRESS', 'Select a valid province for the region');
  const city = muncitiesByCode.get(cityCode);
  if (!city || city.regCode !== regionCode || city.provCode !== provinceCode) {
    fail(422, 'INVALID_ADDRESS', 'Select a valid city or municipality for the province');
  }
  const barangay = barangaysByCode.get(barangayCode);
  if (!barangay || barangay.regCode !== regionCode || barangay.provCode !== provinceCode || barangay.munCityCode !== cityCode) {
    fail(422, 'INVALID_ADDRESS', 'Select a valid barangay for the city or municipality');
  }

  return {
    regionCode, regionName: region.regionName,
    provinceCode, provinceName: province.provName,
    cityCode, cityName: city.munCityName,
    barangayCode, barangayName: barangay.brgyName,
  };
}

const regionRow = code => regionsByCode.has(code) ? ['regions', { _id: code, name: regionsByCode.get(code).regionName }] : null;
// A few PSGC cities (Isabela City, Pateros, the Special Geographic Area) carry a province code with no
// province row; they get a stand-in row so every city keeps a province.
const STAND_IN_PROVINCE_NAMES = { 999: 'Special Geographic Area' };
const standInProvinces = new Map();
for (const city of muncities) {
  if (!provincesByCode.has(city.provCode) && !standInProvinces.has(city.provCode)) {
    standInProvinces.set(city.provCode, { _id: city.provCode, name: STAND_IN_PROVINCE_NAMES[city.provCode] ?? city.munCityName, regionCode: city.regCode });
  }
}
const provinceRow = code => provincesByCode.has(code)
  ? ['provinces', { _id: code, name: provincesByCode.get(code).provName, regionCode: provincesByCode.get(code).regCode }]
  : standInProvinces.has(code) ? ['provinces', standInProvinces.get(code)] : null;

/** Lookup rows (region, province, city) for a PSGC city or municipality code, parents first; null if unknown. */
export function cityChain(cityCode) {
  const city = muncitiesByCode.get(String(cityCode ?? ''));
  if (!city) return null;
  return [
    regionRow(city.regCode), provinceRow(city.provCode),
    ['cities', { _id: city.munCityCode, name: city.munCityName, provinceCode: city.provCode }],
  ].filter(Boolean);
}

/** Lookup rows for a PSGC barangay code and every place above it, parents first; null if unknown. */
export function placeChain(barangayCode) {
  const barangay = barangaysByCode.get(String(barangayCode ?? ''));
  if (!barangay) return null;
  return [
    ...(cityChain(barangay.munCityCode) ?? []),
    ['barangays', { _id: barangay.brgyCode, name: barangay.brgyName, cityCode: barangay.munCityCode }],
  ];
}

/** Every PSGC place as [collection, row] pairs, parents before children (seed script). */
export function* allPlaces() {
  for (const region of regions) yield ['regions', { _id: region.regCode, name: region.regionName }];
  for (const province of provinces) if (province.provCode) yield provinceRow(province.provCode);
  for (const province of standInProvinces.values()) yield ['provinces', province];
  for (const city of muncities) yield ['cities', { _id: city.munCityCode, name: city.munCityName, provinceCode: city.provCode }];
  for (const barangay of barangays) yield ['barangays', { _id: barangay.brgyCode, name: barangay.brgyName, cityCode: barangay.munCityCode }];
}
