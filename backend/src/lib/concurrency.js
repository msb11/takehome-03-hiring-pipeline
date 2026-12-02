function mapWithConcurrency(items, limit, fn) {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError('limit must be a positive integer');
  }
  const list = Array.from(items);
  if (list.length === 0) return Promise.resolve([]);

  const results = new Array(list.length);
  let nextIndex = 0;
  let settled = false;

  return new Promise((resolve, reject) => {
    let active = 0;

    function launch() {
      if (settled) return;
      if (nextIndex >= list.length && active === 0) {
        settled = true;
        resolve(results);
        return;
      }
      while (!settled && active < limit && nextIndex < list.length) {
        const current = nextIndex++;
        active += 1;
        Promise.resolve()
          .then(() => fn(list[current], current))
          .then((value) => {
            if (settled) return;
            results[current] = value;
            active -= 1;
            launch();
          })
          .catch((err) => {
            if (settled) return;
            settled = true;
            reject(err);
          });
      }
    }

    launch();
  });
}

module.exports = { mapWithConcurrency };