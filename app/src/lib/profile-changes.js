const FIELDS = ['firstName', 'lastName', 'middleInitial', 'suffix', 'birthdate', 'sex', 'phone', 'team'];
const ADDRESS = ['regionCode', 'provinceCode', 'cityCode', 'barangayCode'];

/**
 * PATCH body holding only the profile fields that differ from the saved form.
 * Unchanged fields stay out because the server rejects any birthdate once set and any identity field once verified.
 */
export function profileChanges(saved, form) {
  const body = {};
  for (const key of FIELDS) if (form[key] !== saved[key]) body[key] = form[key];
  // The API has no way to clear these, so a blank value means "leave as is".
  if (!body.birthdate) delete body.birthdate;
  if (!body.sex) delete body.sex;
  if (ADDRESS.some(key => form[key] !== saved[key]) && ADDRESS.every(key => form[key])) {
    body.address = Object.fromEntries(ADDRESS.map(key => [key, form[key]]));
  }
  return body;
}
