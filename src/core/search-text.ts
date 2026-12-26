/**
 * The text a record is indexed under, in SQL: the strings of its kind's search fields, and the strings inside those that
 * are arrays. `searchText` in src/core/records.ts makes it from the same words for one write. `data` is the column of the
 * record's JSON and `fields` the JSON array of field names.
 */
export const searchTextSql = (data: string, fields: string) => `trim(
  COALESCE((SELECT group_concat(t.value, ' ') FROM json_each(${data}) t WHERE t.type = 'text' AND t.key IN (SELECT value FROM json_each(${fields}))), '') || ' ' ||
  COALESCE((SELECT group_concat(e.value, ' ') FROM json_each(${data}) t, json_each(t.value) e WHERE t.type = 'array' AND e.type = 'text' AND t.key IN (SELECT value FROM json_each(${fields}))), ''))`;
