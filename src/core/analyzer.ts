import type {
  ComponentContract,
  DesignMdAudit,
  DriftIssue,
  GovernanceAudit,
  MaturityLevel,
  PillarScore,
  PlatformId,
  PlatformParityRow,
  PriorityAction,
  ScoreBreakdown,
  TokenAudit,
} from "../types.js";

export function analyzeDesignSystem(params: {
  tokens: TokenAudit;
  components: ComponentContract[];
  designMd: DesignMdAudit;
  governance: GovernanceAudit;
}): {
  platformsDetected: PlatformId[];
  platformParity: PlatformParityRow[];
  issues: DriftIssue[];
  score: ScoreBreakdown;
} {
  const { tokens, components, designMd, governance } = params;
  const platformsDetected = Array.from(new Set(components.map((c) => c.platform)));
  const issues: DriftIssue[] = [];
  let issueSeq = 1;
  const pushIssue = (issue: Omit<DriftIssue, "id">) => {
    issues.push({ id: `DSD-${String(issueSeq++).padStart(3, "0")}`, ...issue });
  };

  // Group components by normalized name across platforms
  const byComponentName = new Map<string, ComponentContract[]>();
  for (const comp of components) {
    const list = byComponentName.get(comp.name) ?? [];
    list.push(comp);
    byComponentName.set(comp.name, list);
  }

  const platformParity = buildPlatformParity(byComponentName, platformsDetected);

  // 1. DESIGN.md presence, broken links, and code <-> docs alignment
  if (!designMd.exists) {
    pushIssue({
      category: "missing-design-md",
      severity: "error",
      file: designMd.path,
      message: `No DESIGN.md found at "${designMd.path}". Coding agents have no authoritative contract to consult.`,
      suggestion: "Run `ds-doctor init` to generate a starter DESIGN.md from your real tokens and components.",
    });
  } else {
    for (const link of designMd.brokenLinks) {
      pushIssue({
        category: "broken-link",
        severity: "error",
        file: link.file,
        line: link.line,
        message: `Broken relative link "${link.target}" in ${link.file}:${link.line}.`,
        suggestion: "Fix or remove the broken path so agents can resolve referenced ADRs and docs.",
      });
    }

    const docMap = new Map(designMd.components.map((c) => [c.name.toLowerCase(), c]));

    // Components in code vs DESIGN.md
    for (const [compName, entries] of byComponentName.entries()) {
      const docEntry = docMap.get(compName.toLowerCase());
      if (!docEntry) {
        pushIssue({
          category: "missing-in-design-md",
          severity: "error",
          component: compName,
          platform: entries.map((e) => e.platform).join(", "),
          file: entries[0].file,
          message: `Component "${compName}" exists in code (${entries.map((e) => e.platform).join(", ")}) but is missing from ${designMd.path}.`,
          suggestion: `Add a "### ${compName}" section to ${designMd.path} (or run \`ds-doctor sync\`).`,
        });
        continue;
      }

      // Union of code variants/sizes across platforms
      const codeVariants = Array.from(new Set(entries.flatMap((e) => e.variants)));
      const codeSizes = Array.from(new Set(entries.flatMap((e) => e.sizes)));

      if (codeVariants.length > 0 && docEntry.mentionedVariants.length > 0) {
        const docSet = new Set(docEntry.mentionedVariants.map((v) => v.toLowerCase()));
        const codeSet = new Set(codeVariants.map((v) => v.toLowerCase()));

        const missingInDoc = codeVariants.filter((v) => !docSet.has(v.toLowerCase()));
        const ghostInDoc = docEntry.mentionedVariants.filter((v) => !codeSet.has(v.toLowerCase()));

        if (missingInDoc.length > 0) {
          pushIssue({
            category: "variant-drift",
            severity: "error",
            component: compName,
            file: designMd.path,
            line: docEntry.headingLine,
            message: `Component "${compName}" has variant(s) in code missing from ${designMd.path}: ${missingInDoc.join(", ")}.`,
            suggestion: `Run \`ds-doctor sync\` to update the inventory block for "${compName}".`,
          });
        }

        if (ghostInDoc.length > 0) {
          pushIssue({
            category: "variant-drift",
            severity: "warning",
            component: compName,
            file: designMd.path,
            line: docEntry.headingLine,
            message: `${designMd.path} lists variant(s) for "${compName}" not found in code: ${ghostInDoc.join(", ")}.`,
            suggestion: "Remove deprecated variants from DESIGN.md or restore them in code.",
          });
        }
      } else if (codeVariants.length > 0 && docEntry.mentionedVariants.length === 0) {
        pushIssue({
          category: "variant-drift",
          severity: "warning",
          component: compName,
          file: designMd.path,
          line: docEntry.headingLine,
          message: `Component "${compName}" exposes variants (${codeVariants.join(", ")}) in code, but none are listed in ${designMd.path}.`,
          suggestion: `Add a Variants line or inventory block to "### ${compName}" in ${designMd.path}.`,
        });
      }

      if (codeSizes.length > 0 && docEntry.mentionedSizes.length > 0) {
        const docSizes = new Set(docEntry.mentionedSizes.map((s) => s.toLowerCase()));
        const missingSizes = codeSizes.filter((s) => !docSizes.has(s.toLowerCase()));
        if (missingSizes.length > 0) {
          pushIssue({
            category: "size-drift",
            severity: "warning",
            component: compName,
            file: designMd.path,
            line: docEntry.headingLine,
            message: `Component "${compName}" has size/density value(s) missing from ${designMd.path}: ${missingSizes.join(", ")}.`,
            suggestion: `Run \`ds-doctor sync\` to align sizes for "${compName}".`,
          });
        }
      }

      if (!docEntry.hasUsageGuidance) {
        pushIssue({
          category: "missing-usage-guidance",
          severity: "warning",
          component: compName,
          file: designMd.path,
          line: docEntry.headingLine,
          message: `"${compName}" is listed in ${designMd.path} without human usage guidance (When to use / Do & Don't).`,
          suggestion: `Add 2–3 concise Do/Don't rules under "### ${compName}" so agents know when to pick it.`,
        });
      }
    }

    // Ghost components in DESIGN.md that no longer exist in code
    const codeNamesLower = new Set(Array.from(byComponentName.keys()).map((k) => k.toLowerCase()));
    for (const docComp of designMd.components) {
      if (!codeNamesLower.has(docComp.name.toLowerCase())) {
        pushIssue({
          category: "ghost-in-design-md",
          severity: "error",
          component: docComp.name,
          file: designMd.path,
          line: docComp.headingLine,
          message: `Ghost component "${docComp.name}" is documented in ${designMd.path}:${docComp.headingLine} but no matching component exists in code.`,
          suggestion: `Remove "${docComp.name}" from ${designMd.path} or mark it clearly as removed so agents don't import it.`,
        });
      }
    }
  }

  // 2. Cross-platform variant mismatch warnings
  for (const row of platformParity) {
    if (row.variantMismatch) {
      pushIssue({
        category: "variant-drift",
        severity: "warning",
        component: row.component,
        message: `Cross-platform variant mismatch on "${row.component}": ${row.variantMismatch}.`,
        suggestion: "Align variants across platforms or document the intentional platform difference in DESIGN.md.",
      });
    }
  }

  // 3. Token issues (hardcoded colors/helpers + light/dark mode parity)
  for (const finding of tokens.hardcodedFindings) {
    pushIssue({
      category: "hardcoded-value",
      severity: finding.kind === "color-helper" ? "error" : "warning",
      file: finding.file,
      line: finding.line,
      message: finding.message,
      suggestion: "Replace raw color or helper with a semantic token (e.g. bg.*, text.*, border.*, action.*, feedback.*).",
    });
  }

  for (const gap of tokens.modeParityGaps) {
    pushIssue({
      category: "mode-parity",
      severity: "warning",
      message: `Light/dark token parity gap: ${gap}.`,
      suggestion: "Define matching keys across light and dark token sets to prevent broken dark mode surfaces.",
    });
  }

  // 4. Component states & accessibility base checks
  for (const comp of components) {
    if (!comp.isInteractive) continue;
    const missingSignals: string[] = [];
    if (!comp.states.ariaOrA11y) missingSignals.push("ARIA / accessibilityRole");
    if (!comp.states.focusVisible && comp.platform !== "mobile") {
      missingSignals.push("focus-visible");
    }

    if (missingSignals.length > 0) {
      pushIssue({
        category: "missing-state-or-a11y",
        severity: "warning",
        component: comp.name,
        platform: comp.platform,
        file: comp.file,
        message: `Interactive component "${comp.name}" (${comp.platform}) is missing ${missingSignals.join(" and ")}.`,
        suggestion: `Add accessible semantics (${missingSignals.join(", ")}) to ${comp.file}.`,
      });
    }
  }

  const score = computeScore({
    byComponentName,
    components,
    tokens,
    designMd,
    governance,
    issues,
  });

  return { platformsDetected, platformParity, issues, score };
}

function buildPlatformParity(
  byComponentName: Map<string, ComponentContract[]>,
  platformsDetected: PlatformId[]
): PlatformParityRow[] {
  const rows: PlatformParityRow[] = [];

  for (const [name, entries] of Array.from(byComponentName.entries()).sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    const platforms: Record<string, boolean> = {};
    for (const p of platformsDetected) {
      platforms[p] = entries.some((e) => e.platform === p);
    }

    let variantMismatch: string | undefined;
    if (entries.length >= 2) {
      const withVariants = entries.filter((e) => e.variants.length > 0);
      if (withVariants.length >= 2) {
        const union = new Set(withVariants.flatMap((e) => e.variants));
        const diffs: string[] = [];
        for (const e of withVariants) {
          const own = new Set(e.variants);
          const missing = Array.from(union).filter((v) => !own.has(v));
          if (missing.length > 0) {
            diffs.push(`${e.platform} missing [${missing.join(", ")}]`);
          }
        }
        if (diffs.length > 0) {
          variantMismatch = diffs.join("; ");
        }
      }
    }

    rows.push({ component: name, platforms, variantMismatch });
  }

  return rows;
}

function computeScore(params: {
  byComponentName: Map<string, ComponentContract[]>;
  components: ComponentContract[];
  tokens: TokenAudit;
  designMd: DesignMdAudit;
  governance: GovernanceAudit;
  issues: DriftIssue[];
}): ScoreBreakdown {
  const { byComponentName, components, tokens, designMd, governance, issues } = params;
  const totalUniqueComponents = byComponentName.size;

  /* ── Pillar 1: Zero Drift (DESIGN.md vs Code) — 30 pts ── */
  let alignmentScore = 0;
  const alignmentHighlights: string[] = [];
  const alignmentGaps: string[] = [];

  if (!designMd.exists) {
    alignmentScore = 0;
    alignmentGaps.push("No DESIGN.md exists yet to align against code.");
  } else if (totalUniqueComponents === 0) {
    alignmentScore = 15;
    alignmentGaps.push("No components were detected in configured component paths.");
  } else {
    const missingCount = issues.filter((i) => i.category === "missing-in-design-md").length;
    const ghostCount = issues.filter((i) => i.category === "ghost-in-design-md").length;
    const variantDriftCount = issues.filter(
      (i) => i.category === "variant-drift" || i.category === "size-drift"
    ).length;

    // 16 pts: component coverage in DESIGN.md
    const documentedRatio = Math.max(0, (totalUniqueComponents - missingCount) / totalUniqueComponents);
    const coveragePts = Math.round(documentedRatio * 16);

    // 6 pts: zero ghost components
    const ghostPts = Math.max(0, 6 - ghostCount * 3);

    // 8 pts: variant/size alignment
    const variantPts = Math.max(0, 8 - variantDriftCount * 2);

    alignmentScore = clamp(coveragePts + ghostPts + variantPts, 0, 30);

    if (missingCount === 0) {
      alignmentHighlights.push(`All ${totalUniqueComponents} code components are documented in DESIGN.md.`);
    } else {
      alignmentGaps.push(`${missingCount} component(s) exist in code but are missing from DESIGN.md.`);
    }
    if (ghostCount === 0) {
      alignmentHighlights.push("No ghost components found in DESIGN.md.");
    } else {
      alignmentGaps.push(`${ghostCount} ghost component(s) documented in DESIGN.md no longer exist in code.`);
    }
    if (variantDriftCount === 0) {
      alignmentHighlights.push("Documented variants and sizes match code definitions.");
    } else {
      alignmentGaps.push(`${variantDriftCount} variant/size mismatch(es) between code and DESIGN.md.`);
    }
  }

  /* ── Pillar 2: DESIGN.md Quality & Governance for AI — 25 pts ── */
  let docsScore = 0;
  const docsHighlights: string[] = [];
  const docsGaps: string[] = [];

  if (designMd.exists) {
    docsScore += 6;
    docsHighlights.push(`Found ${designMd.path}.`);

    if (designMd.hasTokensSection) docsScore += 3;
    else docsGaps.push("Add a clear Tokens section to DESIGN.md.");

    if (designMd.hasComponentsSection) docsScore += 3;
    else docsGaps.push("Add a structured Components section to DESIGN.md.");

    if (designMd.hasUsageRules) {
      const guidedCount = designMd.components.filter((c) => c.hasUsageGuidance).length;
      const guidanceRatio =
        designMd.components.length > 0 ? guidedCount / designMd.components.length : 1;
      docsScore += Math.round(guidanceRatio * 6);
      if (guidanceRatio < 1) {
        docsGaps.push(
          `${designMd.components.length - guidedCount} documented component(s) lack Do/Don't usage rules.`
        );
      } else {
        docsHighlights.push("Documented components include human usage guidance (Do/Don't).");
      }
    } else {
      docsGaps.push("Include explicit Do/Don't usage rules so agents know when to pick each component.");
    }

    if (designMd.brokenLinks.length === 0 && designMd.emptySections.length === 0) {
      docsScore += 3;
      docsHighlights.push("Zero broken relative links or empty sections in DESIGN.md.");
    } else {
      if (designMd.brokenLinks.length > 0) {
        docsGaps.push(`${designMd.brokenLinks.length} broken relative link(s) in DESIGN.md.`);
      }
      if (designMd.emptySections.length > 0) {
        docsGaps.push(`${designMd.emptySections.length} empty section(s) in DESIGN.md.`);
      }
    }
  } else {
    docsGaps.push("Create DESIGN.md to give AI coding agents an error-free reference.");
  }

  // Governance bonus (4 pts): ADRs + Changelog
  if (governance.adrs.length > 0) {
    docsScore += 2;
    docsHighlights.push(`${governance.adrs.length} ADR(s) detected for architectural context.`);
  } else {
    docsGaps.push("No ADRs detected (docs/adr/) to explain architectural boundaries.");
  }

  if (governance.hasChangelog) {
    docsScore += 2;
    docsHighlights.push("CHANGELOG.md present for versioned release governance.");
  } else {
    docsGaps.push("No CHANGELOG.md detected for release traceability.");
  }

  docsScore = clamp(docsScore, 0, 25);

  /* ── Pillar 3: Semantic Tokens & Real Usage — 25 pts ── */
  let tokenScore = 0;
  const tokenHighlights: string[] = [];
  const tokenGaps: string[] = [];

  if (tokens.tokens.length === 0) {
    tokenGaps.push("No token files (CSS variables, JSON, or W3C tokens) were detected.");
  } else {
    // 10 pts: semantic token coverage (bg, text, border, action, feedback)
    const semanticRatio = Math.min(1, tokens.semanticCategoriesFound.length / 4);
    tokenScore += Math.round(semanticRatio * 10);
    if (tokens.semanticCategoriesFound.length >= 4) {
      tokenHighlights.push(
        `Semantic token taxonomy covers ${tokens.semanticCategoriesFound.join(", ")}.`
      );
    } else {
      tokenGaps.push(
        `Semantic tokens cover only [${tokens.semanticCategoriesFound.join(", ") || "none"}]; aim for bg, text, border, action, feedback.`
      );
    }

    // 6 pts: theme mode support & light/dark parity
    if (tokens.hasLightMode && tokens.hasDarkMode) {
      if (tokens.modeParityGaps.length === 0) {
        tokenScore += 6;
        tokenHighlights.push("Light and dark themes have full token key parity.");
      } else {
        tokenScore += Math.max(2, 6 - tokens.modeParityGaps.length * 2);
        tokenGaps.push(`${tokens.modeParityGaps.length} light/dark token parity gap(s).`);
      }
    } else {
      tokenScore += 2;
      tokenGaps.push("Only a single theme mode detected (no explicit light + dark token parity).");
    }

    // 9 pts: zero hardcoded colors / color helpers inside components
    const hardcodedPenalty = tokens.hardcodedFindings.reduce(
      (acc, f) => acc + (f.kind === "color-helper" ? 4 : 2),
      0
    );
    tokenScore += Math.max(0, 9 - hardcodedPenalty);
    if (tokens.hardcodedFindings.length === 0) {
      tokenHighlights.push("Zero hardcoded hex/rgb values or color helpers found in components.");
    } else {
      tokenGaps.push(
        `${tokens.hardcodedFindings.length} hardcoded color/helper finding(s) inside components.`
      );
    }
  }
  tokenScore = clamp(tokenScore, 0, 25);

  /* ── Pillar 4: Component States & Base Accessibility — 20 pts ── */
  let statesScore = 0;
  const statesHighlights: string[] = [];
  const statesGaps: string[] = [];

  const interactive = components.filter((c) => c.isInteractive);
  if (components.length === 0) {
    statesGaps.push("No components scanned to evaluate states and accessibility.");
  } else if (interactive.length === 0) {
    statesScore = 16;
    statesHighlights.push("Scanned presentational components.");
  } else {
    const a11yRatio = interactive.filter((c) => c.states.ariaOrA11y).length / interactive.length;
    const focusRatio = interactive.filter((c) => c.states.focusVisible).length / interactive.length;
    const disabledRatio = interactive.filter((c) => c.states.disabled).length / interactive.length;
    const asyncOrErrorCoverage =
      components.some((c) => c.states.loading) && components.some((c) => c.states.error)
        ? 4
        : components.some((c) => c.states.loading || c.states.error)
          ? 2
          : 0;

    statesScore = clamp(
      Math.round(a11yRatio * 8 + focusRatio * 4 + Math.min(1, disabledRatio * 1.4) * 4 + asyncOrErrorCoverage),
      0,
      20
    );

    const missingA11y = interactive.filter((c) => !c.states.ariaOrA11y);
    if (missingA11y.length === 0) {
      statesHighlights.push("All interactive components expose ARIA / native accessibility roles.");
    } else {
      statesGaps.push(
        `${missingA11y.length} interactive component(s) lack ARIA/accessibility semantics (${missingA11y.map((c) => c.name).join(", ")}).`
      );
    }

    const missingFocus = interactive.filter((c) => !c.states.focusVisible && c.platform !== "mobile");
    if (missingFocus.length === 0) {
      statesHighlights.push("Web interactive components include focus-visible handling.");
    } else {
      statesGaps.push(
        `${missingFocus.length} web interactive component(s) lack focus-visible styles (${missingFocus.map((c) => c.name).join(", ")}).`
      );
    }
  }

  const pillars: PillarScore[] = [
    {
      id: "alignment",
      label: "Zero Drift (DESIGN.md vs Code)",
      score: alignmentScore,
      maxScore: 30,
      highlights: alignmentHighlights,
      gaps: alignmentGaps,
    },
    {
      id: "documentation",
      label: "AI-Ready Documentation & Governance",
      score: docsScore,
      maxScore: 25,
      highlights: docsHighlights,
      gaps: docsGaps,
    },
    {
      id: "tokens",
      label: "Semantic Tokens & Clean Usage",
      score: tokenScore,
      maxScore: 25,
      highlights: tokenHighlights,
      gaps: tokenGaps,
    },
    {
      id: "states-a11y",
      label: "Component States & Base Accessibility",
      score: statesScore,
      maxScore: 20,
      highlights: statesHighlights,
      gaps: statesGaps,
    },
  ];

  const total = clamp(
    pillars.reduce((sum, p) => sum + p.score, 0),
    0,
    100
  );

  const { maturityLevel, maturityLabel } = getMaturity(total);
  const topActions = buildTopActions(pillars, designMd, tokens, issues);

  return {
    total,
    maxTotal: 100,
    maturityLevel,
    maturityLabel,
    pillars,
    topActions,
  };
}

function getMaturity(total: number): { maturityLevel: MaturityLevel; maturityLabel: string } {
  if (total >= 85) return { maturityLevel: 4, maturityLabel: "Level 4 · Agent-Ready" };
  if (total >= 65) return { maturityLevel: 3, maturityLabel: "Level 3 · Governed" };
  if (total >= 40) return { maturityLevel: 2, maturityLabel: "Level 2 · Emerging" };
  return { maturityLevel: 1, maturityLabel: "Level 1 · Foundation" };
}

function buildTopActions(
  pillars: PillarScore[],
  designMd: DesignMdAudit,
  tokens: TokenAudit,
  issues: DriftIssue[]
): PriorityAction[] {
  const actions: PriorityAction[] = [];

  if (!designMd.exists) {
    actions.push({
      title: "Generate DESIGN.md with `ds-doctor init`",
      estimatedPoints: 35,
      rationale:
        "Creates an accurate component & token inventory from code so AI agents stop guessing props.",
    });
  } else {
    const missingComps = issues.filter((i) => i.category === "missing-in-design-md").length;
    const ghosts = issues.filter((i) => i.category === "ghost-in-design-md").length;
    const variantDrifts = issues.filter((i) => i.category === "variant-drift").length;

    if (missingComps + ghosts + variantDrifts > 0) {
      actions.push({
        title: "Sync DESIGN.md inventory with code (`ds-doctor sync`)",
        estimatedPoints: Math.min(20, missingComps * 4 + ghosts * 3 + variantDrifts * 2),
        rationale: `Resolves ${missingComps} undocumented, ${ghosts} ghost, and ${variantDrifts} variant drift finding(s).`,
      });
    }

    if (designMd.brokenLinks.length > 0) {
      actions.push({
        title: `Fix ${designMd.brokenLinks.length} broken link(s) in ${designMd.path}`,
        estimatedPoints: 3,
        rationale: "Ensures AI agents can read every ADR and reference linked from DESIGN.md.",
      });
    }

    const missingGuidance = issues.filter((i) => i.category === "missing-usage-guidance").length;
    if (missingGuidance > 0) {
      actions.push({
        title: `Add Do/Don't usage rules to ${missingGuidance} component(s)`,
        estimatedPoints: Math.min(6, missingGuidance * 2),
        rationale: "Code tells agents what exists; usage rules tell them when and how to choose it.",
      });
    }
  }

  if (tokens.hardcodedFindings.length > 0) {
    actions.push({
      title: `Replace ${tokens.hardcodedFindings.length} hardcoded color/helper occurrence(s) with semantic tokens`,
      estimatedPoints: Math.min(9, tokens.hardcodedFindings.length * 3),
      rationale: "Keeps dark mode, multi-brand theming, and agent-generated UI consistent.",
    });
  }

  if (tokens.modeParityGaps.length > 0) {
    actions.push({
      title: `Close ${tokens.modeParityGaps.length} light/dark token parity gap(s)`,
      estimatedPoints: Math.min(4, tokens.modeParityGaps.length * 2),
      rationale: "Prevents missing semantic colors when switching between light and dark mode.",
    });
  }

  const a11yGaps = issues.filter((i) => i.category === "missing-state-or-a11y").length;
  if (a11yGaps > 0) {
    actions.push({
      title: `Add ARIA & focus-visible states to ${a11yGaps} interactive component(s)`,
      estimatedPoints: Math.min(8, a11yGaps * 3),
      rationale: "Ensures agent-composed screens inherit keyboard and screen-reader accessibility.",
    });
  }

  // Fallback from lowest-scoring pillar if nothing else triggered
  if (actions.length === 0) {
    const weakest = [...pillars].sort((a, b) => a.score / a.maxScore - b.score / b.maxScore)[0];
    if (weakest && weakest.gaps.length > 0) {
      actions.push({
        title: weakest.gaps[0],
        estimatedPoints: weakest.maxScore - weakest.score,
        rationale: `Highest remaining headroom in "${weakest.label}".`,
      });
    }
  }

  return actions.sort((a, b) => b.estimatedPoints - a.estimatedPoints).slice(0, 3);
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}
