async function paginate(query, countFilter, Model, { page = 1, perPage = 20 } = {}) {
  page = Math.max(parseInt(page, 10) || 1, 1);
  const total = await Model.countDocuments(countFilter);
  const pages = Math.max(Math.ceil(total / perPage), 1);
  if (page > pages) page = pages;
  const items = await query.skip((page - 1) * perPage).limit(perPage);
  return { items, total, page, pages, perPage };
}
module.exports = { paginate };
