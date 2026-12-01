// Reads the design system straight from the source files, so this page never needs updating by hand.

export type Token = { name: string; value: string; note: string };
export type TokenSection = { title: string; notes: string[]; tokens: Token[] };

/** Splits tokens.css into its "---- Section ----" groups, keeping each token's trailing comment. */
export function parseTokens(css: string): TokenSection[] {
  const sections: TokenSection[] = [];
  let current: TokenSection | null = null;
  let block: string[] | null = null; // lines of a multi-line comment
  for (const line of css.split("\n")) {
    const heading = line.match(/\/\*\s*-{2,}\s*(.+?)\s*-{2,}\s*\*\//);
    if (heading) {
      current = { title: heading[1], notes: [], tokens: [] };
      sections.push(current);
      continue;
    }
    if (block) {
      const text = line.replace(/^\s*\*\/?\s?/, "").replace(/\*\/\s*$/, "").trim();
      if (text) block.push(text);
      if (line.includes("*/")) {
        // A comment block inside a group starts a sub-group, titled by its first sentence.
        if (current) {
          const [title, ...rest] = block.join(" ").split(/(?<=\.)\s/);
          current = { title: title.replace(/\.$/, ""), notes: rest.length ? [rest.join(" ")] : [], tokens: [] };
          sections.push(current);
        }
        block = null;
      }
      continue;
    }
    if (/^\s*\/\*/.test(line) && !line.includes("*/")) {
      block = [];
      continue;
    }
    const decl = line.match(/^\s*(--[\w-]+)\s*:\s*(.+?);\s*(?:\/\*\s*(.*?)\s*\*\/)?\s*$/);
    if (decl && current) current.tokens.push({ name: decl[1], value: decl[2], note: decl[3] ?? "" });
  }
  return sections;
}

/** Every class name used in a selector in styles.css, in order of first use. */
export function parseClasses(css: string): string[] {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = withoutComments.match(/[^{}]+(?=\{)/g) ?? [];
  const seen = new Set<string>();
  for (const sel of selectors) {
    if (sel.trim().startsWith("@")) continue;
    for (const m of sel.matchAll(/\.([a-zA-Z][\w-]*)/g)) seen.add(m[1]);
  }
  return [...seen];
}
