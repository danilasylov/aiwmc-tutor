// Название книги → id для URL и папки в public/data/books/.
export function slugify(title) {
  return title
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '') // диакритика (после NFKD-разложения на буква+знак)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}
