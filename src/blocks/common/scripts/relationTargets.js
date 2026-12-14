/**
 * Load the entries a relation points at, from the relation's own subject.
 *
 * A relation's targets are named by URI in the subject's metadata, so their
 * types — and anything else about them — are only knowable once loaded. The
 * lists that render a relation and the sections deciding whether to show those
 * lists need the same set, and need to agree on it, so the load lives here.
 *
 * Nothing is loaded when the relation has no URI-valued statements, which keeps
 * the absent-relation case free of a request.
 *
 * `loadEntriesByResourceURIs` answers from the entrystore's entry cache before
 * it queries, so handing it URIs already loaded costs no request. That is what
 * lets several callers follow the same relation without memoising here.
 *
 * @param {object} registry - the block registry
 * @param {object} entry - the entry the relation is followed from
 * @param {string} relation - the predicate to follow
 * @returns {Promise<Array<object>>} the resolved targets, in metadata order
 */
export const loadRelationTargets = async (registry, entry, relation) => {
  const uris = [
    ...new Set(
      entry
        .getAllMetadata()
        .find(entry.getResourceURI(), relation)
        .filter((stmt) => stmt.getType() === 'uri')
        .map((stmt) => stmt.getValue())
    ),
  ];
  if (uris.length === 0) {
    return [];
  }
  // loadEntriesByResourceURIs tolerates misses, leaving falsy holes.
  return (
    await registry
      .get('entrystoreutil')
      .loadEntriesByResourceURIs(uris, undefined, true)
  ).filter(Boolean);
};

/**
 * Keep the targets carrying one of the given `rdf:type` values.
 *
 * The type is read from each target's own metadata, which is the whole reason
 * they had to be loaded. An empty or absent type is no filter at all.
 *
 * @param {Array<object>} targets - loaded entries, as returned above
 * @param {string|string[]} [rdftype] - the type or types to keep
 * @returns {Array<object>} the targets of that type, in the order given
 */
export const targetsOfType = (targets, rdftype) => {
  const types = rdftype ? [].concat(rdftype) : [];
  if (!types.length) {
    return targets;
  }
  return targets.filter((target) =>
    types.some(
      (type) =>
        target.getAllMetadata().find(target.getResourceURI(), 'rdf:type', type)
          .length > 0
    )
  );
};

/**
 * Keep the targets satisfying a block's `constraints`, checked on the client.
 *
 * The runtime drops `constraints` on a relation with more than ten targets
 * (BLOCKS-323), so a list filtering a relation has to apply them itself. Only
 * the presence form is implemented — `'pred': '<*>'` keeps the targets with a
 * URI value for `pred`, `'~pred': '<*>'` those without — matching what the
 * runtime's Solr query does for it. Several constraints must all hold, as they
 * do in the query. Any other form throws rather than being skipped: a silently
 * ignored constraint is the very failure this exists to work around.
 *
 * @param {Array<object>} targets - loaded entries, as returned by
 *   `loadRelationTargets`
 * @param {object} [constraints] - the block's `constraints`
 * @returns {Array<object>} the targets satisfying every constraint, in the
 *   order given
 */
export const targetsMatching = (targets, constraints = {}) => {
  const tests = Object.entries(constraints).map(([key, value]) => {
    if (value !== '<*>') {
      throw new TypeError(
        `targetsMatching: only '<*>' constraints are supported, got ${key}: ${JSON.stringify(value)}.`
      );
    }
    const negated = key.startsWith('~');
    const predicate = negated ? key.slice(1) : key;
    return (target) =>
      target
        .getAllMetadata()
        .find(target.getResourceURI(), predicate)
        .some((stmt) => stmt.getType() === 'uri') !== negated;
  });
  return targets.filter((target) => tests.every((test) => test(target)));
};
