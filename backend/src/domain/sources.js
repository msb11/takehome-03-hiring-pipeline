function sortSources(values) {
  return values
    .filter((v) => typeof v === 'string' && v.trim() !== '')
    .sort((a, b) => {
      const al = a.toLowerCase();
      const bl = b.toLowerCase();
      if (al !== bl) return al < bl ? -1 : 1;
      return a < b ? -1 : a > b ? 1 : 0;
    });
}

module.exports = { sortSources };