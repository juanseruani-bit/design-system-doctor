import path from "node:path";
import ts from "typescript";
import type {
  ComponentContract,
  ComponentStates,
  PlatformSourceConfig,
  PropDefinition,
} from "../types.js";
import { relativePosix, safeReadText, walkFiles } from "./fs-utils.js";

const IGNORED_BASENAMES = new Set(["index.ts", "index.tsx", "utils.ts", "cn.ts"]);

const INTERACTIVE_NAME_PATTERN =
  /(button|input|select|switch|toggle|checkbox|radio|tab|dialog|modal|drawer|sheet|dropdown|menu|combobox|accordion|slider|listitem|link|textarea|popover|tooltip|date)/i;

const VARIANT_PROP_NAMES = new Set(["variant", "tone", "appearance", "intent", "severity", "color"]);
const SIZE_PROP_NAMES = new Set(["size", "density"]);

export function readComponents(
  rootDir: string,
  platformSources: PlatformSourceConfig[],
  ignoreSubstrings: string[] = []
): { components: ComponentContract[]; filesScanned: string[] } {
  const absRoot = path.resolve(rootDir);
  const components: ComponentContract[] = [];
  const filesScanned: string[] = [];

  for (const source of platformSources) {
    for (const relPath of source.paths) {
      const absDir = path.resolve(absRoot, relPath);
      const files = walkFiles(absDir, {
        extensions: [".tsx", ".ts"],
        ignoreSubstrings,
      });

      for (const absFile of files) {
        const base = path.basename(absFile);
        const lowerBase = base.toLowerCase();
        if (
          IGNORED_BASENAMES.has(lowerBase) ||
          lowerBase.endsWith(".d.ts") ||
          lowerBase.includes(".test.") ||
          lowerBase.includes(".spec.") ||
          lowerBase.includes(".stories.") ||
          lowerBase.includes("themeprovider")
        ) {
          continue;
        }

        const content = safeReadText(absFile);
        if (!content) continue;

        filesScanned.push(absFile);
        const contract = parseComponentFile(
          content,
          relativePosix(absRoot, absFile),
          source.platform,
          source.packageName
        );
        if (contract) {
          components.push(contract);
        }
      }
    }
  }

  return { components, filesScanned };
}

export function parseComponentFile(
  sourceText: string,
  relFile: string,
  platform: string,
  packageName?: string
): ComponentContract | null {
  const sf = ts.createSourceFile(
    relFile,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    relFile.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );

  // 1. Collect local string-union type aliases: `type ButtonVariant = "primary" | "ghost"`
  const typeAliases = new Map<string, string[]>();
  // 2. Collect exported interfaces/props: `interface ButtonProps { ... }`
  const interfaces = new Map<string, PropDefinition[]>();
  // 3. Collect cva() definitions: `{ variants: { variant: { ... }, size: { ... } }, defaultVariants: { ... } }`
  const cvaVariants = new Map<string, string[]>();
  const cvaDefaults = new Map<string, string>();
  // 4. Collect named bottom exports: `export { Button, buttonVariants }`
  const namedExports = new Set<string>();
  // 5. Collect PascalCase component declarations & destructured defaults
  const candidateComponents: Array<{
    name: string;
    isExported: boolean;
    propsTypeName?: string;
    defaults: Map<string, string>;
  }> = [];

  function visit(node: ts.Node) {
    if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause)) {
      for (const spec of node.exportClause.elements) {
        const localName = (spec.propertyName ?? spec.name).text;
        namedExports.add(localName);
        namedExports.add(spec.name.text);
      }
    }

    if (ts.isTypeAliasDeclaration(node)) {
      const literals = extractStringLiterals(node.type, typeAliases);
      if (literals.length > 0) {
        typeAliases.set(node.name.text, literals);
      } else if (ts.isTypeLiteralNode(node.type)) {
        const props = extractMembersAsProps(node.type.members, typeAliases, sf);
        if (props.length > 0) interfaces.set(node.name.text, props);
      }
    }

    if (ts.isInterfaceDeclaration(node)) {
      const props = extractMembersAsProps(node.members, typeAliases, sf);
      interfaces.set(node.name.text, props);
    }

    // Detect `cva("...", { variants: { variant: { ... } }, defaultVariants: { ... } })`
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "cva") {
      extractCvaMetadata(node, cvaVariants, cvaDefaults);
    }

    // Function component: `export function Button(...)` or `function Button(...)` + `export { Button }`
    if (ts.isFunctionDeclaration(node) && node.name) {
      const name = node.name.text;
      if (isPascalCase(name)) {
        const { propsTypeName, defaults } = extractFunctionParamMeta(node.parameters[0], sf);
        candidateComponents.push({
          name,
          isExported: hasExportModifier(node),
          propsTypeName,
          defaults,
        });
      }
    }

    // Const component: `const Button = React.forwardRef(...)` or arrow function
    if (ts.isVariableStatement(node)) {
      const stmtExported = hasExportModifier(node);
      for (const decl of node.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue;
        const name = decl.name.text;
        if (!isPascalCase(name) || !decl.initializer) continue;

        const init = decl.initializer;
        if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
          const { propsTypeName, defaults } = extractFunctionParamMeta(init.parameters[0], sf);
          candidateComponents.push({
            name,
            isExported: stmtExported,
            propsTypeName,
            defaults,
          });
        } else if (ts.isCallExpression(init)) {
          const callText = init.expression.getText(sf);
          if (/forwardRef|memo/i.test(callText)) {
            let propsTypeName: string | undefined;
            if (init.typeArguments && init.typeArguments.length >= 2) {
              propsTypeName = init.typeArguments[1].getText(sf);
            }
            const firstArg = init.arguments[0];
            const defaults = new Map<string, string>();
            if (firstArg && (ts.isArrowFunction(firstArg) || ts.isFunctionExpression(firstArg))) {
              const paramMeta = extractFunctionParamMeta(firstArg.parameters[0], sf);
              if (!propsTypeName) propsTypeName = paramMeta.propsTypeName;
              for (const [k, v] of paramMeta.defaults) defaults.set(k, v);
            }
            candidateComponents.push({
              name,
              isExported: stmtExported,
              propsTypeName,
              defaults,
            });
          }
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sf);

  const exportedComponents = candidateComponents.filter(
    (c) => c.isExported || namedExports.has(c.name)
  );

  if (exportedComponents.length === 0) {
    return null;
  }

  // Pick the primary component matching the filename (handles shadcn files exporting sub-primitives)
  const fileStem = path
    .basename(relFile, path.extname(relFile))
    .replace(/[-_]/g, "")
    .toLowerCase();

  const primary =
    exportedComponents.find((c) => c.name.toLowerCase() === fileStem) ?? exportedComponents[0];

  // Resolve props interface
  const candidateInterfaceNames = [
    primary.propsTypeName,
    `${primary.name}Props`,
    "Props",
  ].filter((n): n is string => Boolean(n));

  let props: PropDefinition[] = [];
  for (const ifaceName of candidateInterfaceNames) {
    const found = interfaces.get(ifaceName);
    if (found) {
      props = found.map((p) => ({
        ...p,
        enumValues: p.enumValues ?? resolveTypeAliasFromText(p.type, typeAliases),
        defaultValue: primary.defaults.get(p.name) ?? cvaDefaults.get(p.name) ?? p.defaultValue,
      }));
      break;
    }
  }

  // Merge CVA variant props when the component uses VariantProps<typeof fooVariants>
  for (const [propName, values] of cvaVariants.entries()) {
    const existing = props.find((p) => p.name === propName);
    if (existing) {
      if (!existing.enumValues || existing.enumValues.length === 0) {
        existing.enumValues = values;
      }
      if (!existing.defaultValue && cvaDefaults.has(propName)) {
        existing.defaultValue = cvaDefaults.get(propName);
      }
    } else {
      props.push({
        name: propName,
        type: values.map((v) => `"${v}"`).join(" | "),
        enumValues: values,
        optional: true,
        defaultValue: cvaDefaults.get(propName),
      });
    }
  }

  const variants = extractNamedEnumValues(props, VARIANT_PROP_NAMES, cvaVariants);
  const sizes = extractNamedEnumValues(props, SIZE_PROP_NAMES, cvaVariants);
  const states = detectStates(sourceText, props, platform);
  const isInteractive =
    INTERACTIVE_NAME_PATTERN.test(primary.name) ||
    /\b(onClick|onPress|onChange|onSubmit|onClose|onSelect|<button|<input|<select|Pressable)\b/.test(
      sourceText
    );

  return {
    name: primary.name,
    platform,
    packageName,
    file: relFile,
    props,
    variants,
    sizes,
    states,
    isInteractive,
  };
}

function hasExportModifier(node: ts.HasModifiers): boolean {
  const mods = ts.getModifiers(node);
  return Boolean(mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

function isPascalCase(name: string): boolean {
  return /^[A-Z][A-Za-z0-9]*$/.test(name);
}

function extractStringLiterals(
  typeNode: ts.TypeNode,
  aliases: Map<string, string[]>
): string[] {
  if (ts.isLiteralTypeNode(typeNode) && ts.isStringLiteral(typeNode.literal)) {
    return [typeNode.literal.text];
  }
  if (ts.isUnionTypeNode(typeNode)) {
    const out: string[] = [];
    for (const part of typeNode.types) {
      out.push(...extractStringLiterals(part, aliases));
    }
    return out;
  }
  if (ts.isTypeReferenceNode(typeNode) && ts.isIdentifier(typeNode.typeName)) {
    return aliases.get(typeNode.typeName.text) ?? [];
  }
  return [];
}

function extractMembersAsProps(
  members: ts.NodeArray<ts.TypeElement>,
  aliases: Map<string, string[]>,
  sf: ts.SourceFile
): PropDefinition[] {
  const props: PropDefinition[] = [];
  for (const member of members) {
    if (!ts.isPropertySignature(member) || !member.name) continue;
    const name = member.name.getText(sf).replace(/^["']|["']$/g, "");
    const typeText = member.type ? member.type.getText(sf).trim() : "unknown";
    const enumValues = member.type ? extractStringLiterals(member.type, aliases) : [];
    props.push({
      name,
      type: typeText,
      enumValues: enumValues.length > 0 ? enumValues : undefined,
      optional: Boolean(member.questionToken),
    });
  }
  return props;
}

function resolveTypeAliasFromText(
  typeText: string,
  aliases: Map<string, string[]>
): string[] | undefined {
  const trimmed = typeText.replace(/\s*\|\s*undefined\b/g, "").trim();
  const found = aliases.get(trimmed);
  return found && found.length > 0 ? found : undefined;
}

function extractFunctionParamMeta(
  param: ts.ParameterDeclaration | undefined,
  sf: ts.SourceFile
): { propsTypeName?: string; defaults: Map<string, string> } {
  const defaults = new Map<string, string>();
  if (!param) return { defaults };

  let propsTypeName: string | undefined;
  if (param.type && ts.isTypeReferenceNode(param.type) && ts.isIdentifier(param.type.typeName)) {
    propsTypeName = param.type.typeName.text;
  }

  if (ts.isObjectBindingPattern(param.name)) {
    for (const el of param.name.elements) {
      if (ts.isIdentifier(el.name) && el.initializer) {
        defaults.set(el.name.text, el.initializer.getText(sf).replace(/^["']|["']$/g, ""));
      }
    }
  }

  return { propsTypeName, defaults };
}

function extractCvaMetadata(
  call: ts.CallExpression,
  cvaVariants: Map<string, string[]>,
  cvaDefaults: Map<string, string>
) {
  const configArg = call.arguments[1];
  if (!configArg || !ts.isObjectLiteralExpression(configArg)) return;

  for (const prop of configArg.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key = prop.name.getText().replace(/^["']|["']$/g, "");

    if (key === "variants" && ts.isObjectLiteralExpression(prop.initializer)) {
      for (const variantProp of prop.initializer.properties) {
        if (
          ts.isPropertyAssignment(variantProp) &&
          ts.isObjectLiteralExpression(variantProp.initializer)
        ) {
          const variantName = variantProp.name.getText().replace(/^["']|["']$/g, "");
          const options: string[] = [];
          for (const opt of variantProp.initializer.properties) {
            if (ts.isPropertyAssignment(opt) || ts.isShorthandPropertyAssignment(opt)) {
              options.push(opt.name.getText().replace(/^["']|["']$/g, ""));
            }
          }
          if (options.length > 0) {
            cvaVariants.set(variantName, options);
          }
        }
      }
    }

    if (key === "defaultVariants" && ts.isObjectLiteralExpression(prop.initializer)) {
      for (const defProp of prop.initializer.properties) {
        if (ts.isPropertyAssignment(defProp) && ts.isStringLiteral(defProp.initializer)) {
          const defKey = defProp.name.getText().replace(/^["']|["']$/g, "");
          cvaDefaults.set(defKey, defProp.initializer.text);
        }
      }
    }
  }
}

function extractNamedEnumValues(
  props: PropDefinition[],
  allowedPropNames: Set<string>,
  cvaVariants: Map<string, string[]>
): string[] {
  for (const prop of props) {
    if (allowedPropNames.has(prop.name.toLowerCase()) && prop.enumValues?.length) {
      return prop.enumValues;
    }
  }
  for (const [key, vals] of cvaVariants.entries()) {
    if (allowedPropNames.has(key.toLowerCase()) && vals.length > 0) {
      return vals;
    }
  }
  return [];
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function detectStates(
  rawSourceText: string,
  props: PropDefinition[],
  platform: string
): ComponentStates {
  const sourceText = stripComments(rawSourceText);
  const propNames = new Set(props.map((p) => p.name.toLowerCase()));

  const usesAccessiblePrimitive =
    /["'](@mui\/material|@radix-ui\/|@base-ui\/react|@headlessui\/react|react-aria)/i.test(
      sourceText
    );

  const disabled =
    propNames.has("disabled") ||
    /\b(disabled|aria-disabled|Mui-disabled|disabled:)\b/.test(sourceText);

  const loading =
    propNames.has("loading") ||
    propNames.has("isloading") ||
    /\b(loading|isLoading|aria-busy|CircularProgress|ActivityIndicator)\b/.test(sourceText);

  const error =
    propNames.has("error") ||
    propNames.has("invalid") ||
    propNames.has("isinvalid") ||
    propNames.has("errormessage") ||
    /\b(aria-invalid|errorMessage|feedback\.danger|border\.error|destructive)\b/.test(sourceText);

  const focusVisible =
    platform === "mobile"
      ? /\b(accessibilityRole|Pressable|Touchable|onFocus|Modal|Switch|TextInput)\b/.test(
          sourceText
        )
      : /\b(focus-visible|focusVisible|&:focus-visible|onFocus|focus-within)\b/.test(sourceText) ||
        usesAccessiblePrimitive;

  const ariaOrA11y =
    usesAccessiblePrimitive ||
    /\b(aria-[a-z]+|role=|accessibilityRole|accessibilityState|accessibilityLabel|accessibilityViewIsModal)\b/.test(
      sourceText
    );

  return {
    disabled,
    loading,
    error,
    focusVisible,
    ariaOrA11y,
  };
}
