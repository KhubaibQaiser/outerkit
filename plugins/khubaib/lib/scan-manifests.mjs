const HEADER = /^\s*\[(.*)\]\s*(?:#.*)?$/;
const NAME = /^\s*([A-Za-z0-9_.-]+)/;
const KEY = /^\s*["']?([A-Za-z0-9_-]+)["']?(?:\.[A-Za-z0-9_-]+)?\s*=/;
const ARRAY = /^\s*["']?([A-Za-z0-9_.-]+)["']?\s*=\s*\[/;
const TOKEN = /"[^"]*"|'[^']*'|#.*|\]/g;
const POETRY = /^tool\.poetry(\.group\.[^.]+)?\.(dev-)?dependencies(\.([A-Za-z0-9_.-]+))?$/;
const CARGO = /(^|\.)(dev-|build-)?dependencies(\.([A-Za-z0-9_-]+))?$/;

function requirements(lines) {
  return lines.flatMap((line, index) => {
    const [, name] = line.match(NAME) ?? [];
    return name ? [{ name, line: index + 1 }] : [];
  });
}

function goModules(lines) {
  let required = false;
  return lines.flatMap((line, index) => {
    if (/^\s*require\s*\(/.test(line)) required = true;
    else if (/^\s*\)/.test(line)) required = false;
    const [, keyword, name] = line.match(/^\s*(require\s+)?([\w./-]+)\s+v\d/) ?? [];
    return name && (required || keyword) ? [{ name, line: index + 1 }] : [];
  });
}

function arrayItems(text) {
  const items = [];
  for (const [token] of text.matchAll(TOKEN)) {
    if (token === ']') return { items, closed: true };
    if (token.startsWith('#')) break;
    const [, name] = token.slice(1, -1).match(NAME) ?? [];
    if (name) items.push(name);
  }
  return { items, closed: false };
}

function tables(lines, header, entry) {
  let section = '';
  return lines.flatMap((line, index) => {
    const [, title] = line.match(HEADER) ?? [];
    if (title !== undefined) section = title.trim();
    const names = title === undefined ? entry(section, line) : header(section);
    return names.map((name) => ({ name, line: index + 1 }));
  });
}

function pyproject(lines) {
  let open = false;
  return tables(
    lines,
    (section) => {
      open = false;
      const name = section.match(POETRY)?.[4];
      return name ? [name] : [];
    },
    (section, line) => {
      const poetry = section.match(POETRY);
      if (poetry) return poetry[4] ? [] : [line.match(KEY)?.[1]].filter(Boolean);
      let rest = line;
      if (!open) {
        const [start, key] = line.match(ARRAY) ?? [];
        const wanted = section === 'project' ? key === 'dependencies' : section === 'project.optional-dependencies' || section === 'dependency-groups';
        if (!start || !wanted) return [];
        rest = line.slice(start.length);
      }
      const { items, closed } = arrayItems(rest);
      open = !closed;
      return items;
    },
  );
}

function cargo(lines) {
  return tables(
    lines,
    (section) => [section.match(CARGO)?.[4]].filter(Boolean),
    (section, line) => {
      const found = section.match(CARGO);
      return found && !found[4] ? [line.match(KEY)?.[1]].filter(Boolean) : [];
    },
  );
}

export const MANIFESTS = { 'pyproject.toml': pyproject, 'requirements.txt': requirements, 'go.mod': goModules, 'Cargo.toml': cargo };
