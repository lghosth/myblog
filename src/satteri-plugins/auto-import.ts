import { parse, resolve } from "node:path";
import { defineMdastPlugin, type MdastPluginDefinition } from "satteri";

type NamedImport = string | [from: string, as: string];
type ImportsConfigItem = string | Record<string, string[] | string>;
type ImportsConfig = ImportsConfigItem[];

const resolveModulePath = (path: string): string => {
  if (path.startsWith(".")) return resolve(path);
  return path;
};

function getDefaultImportName(path: string): string {
  return parse(path).name.replaceAll(/[^\w]/g, "");
}

function formatImport(imported: string, module: string): string {
  return `import ${imported} from ${JSON.stringify(module)};`;
}

function formatNamedImports(namedImport: NamedImport[]): string {
  const imports: string[] = [];
  for (const imp of namedImport) {
    if (typeof imp === "string") {
      imports.push(imp);
    } else {
      const [from, as] = imp;
      imports.push(`${from} as ${as}`);
    }
  }
  return `{ ${imports.join(", ")} }`;
}

function processImportsConfig(config: ImportsConfig): string[] {
  const imports: string[] = [];
  for (const option of config) {
    if (typeof option === "string") {
      imports.push(formatImport(getDefaultImportName(option), resolveModulePath(option)));
    } else {
      for (const path in option) {
        const namedImportsOrNamespace = option[path];
        if (typeof namedImportsOrNamespace === "string") {
          imports.push(formatImport(`* as ${namedImportsOrNamespace}`, resolveModulePath(path)));
        } else {
          const importString = formatNamedImports(namedImportsOrNamespace);
          imports.push(formatImport(importString, resolveModulePath(path)));
        }
      }
    }
  }
  return imports;
}

function generateImportsNode(config: ImportsConfig) {
  const imports = processImportsConfig(config);
  const value = imports.join("\n");
  // satteri 的 mdxjsEsm 节点只需 value 字段（import 语句字符串）
  return {
    type: "mdxjsEsm" as const,
    value,
  };
}

export interface SatteriAutoImportOptions {
  /** 仅对 .mdx 文件注入（默认 true，.md 文件不编译 JSX） */
  mdxOnly?: boolean;
}

/** 在遍历前直接向文档根节点添加导入，兼容以 JSX 开头或仅含 JSX 的 MDX。 */
export default function satteriAutoImport(
  importsConfig: ImportsConfig,
  { mdxOnly = true }: SatteriAutoImportOptions = {},
): MdastPluginDefinition {
  const imports = generateImportsNode(importsConfig);
  return defineMdastPlugin({
    name: "auto-import",
    before(root, ctx) {
      if (mdxOnly && ctx.sourceFormat !== "mdx") return;
      ctx.prependChild(root, imports);
    },
  });
}
