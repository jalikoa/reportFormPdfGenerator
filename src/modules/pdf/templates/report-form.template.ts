// src/modules/pdf/templates/report-card.template.ts
//
// Student Academic Report Card — A4 Portrait, one page per student,
// batch-merged into a single PDF buffer.
//
// § 1   Data types          — ReportData, PerformanceRow
// § 2   ReportConfig        — config-driven feature toggles & column control
// § 3   Theme system        — 38 built-in themes + full extension API
// § 4   Layout primitives   — Box · snap · inset · stackV · stackH · splitH
// § 5   Ctx                 — chainable, type-safe PDFKit wrapper
// § 6   Micro-helpers       — decode · fit · gradeColor · stripPct · ordinal
// § 7   Drawing atoms       — drawSchoolCrest · drawPersonIcon · buildQrBuffer
// § 8   Charts              — drawSubjectAreaChart · drawTrendBarChart
// § 9   Page sections       — drawHeader · drawTitleBar · drawInfoRow ·
//                             drawSummaryBar · drawSubjectsTable ·
//                             drawTrendRemarks · drawFooterBar · drawMottoBar
// § 10  Page layout         — buildPageLayout (fully dynamic, zero overflow)
// § 11  Template class      — ReportCardTemplate.generate / generateBatch

// ═══════════════════════════════════════════════════════════════════════════════
// § 1  DATA TYPES  — mirror the API response exactly
// ═══════════════════════════════════════════════════════════════════════════════

export interface PerformanceRow {
  subject: string;
  cat1: string;
  cat2: string;
  cat3: string;
  endTerm: string;
  subjectVap: number;
  rank: string;
  comment: string;
  teacher: string;
  marksDev: string;
  grade: string;
  gradeClass: string;
}

export interface ReportData {
  school: { name: string; address: string; contact: string; logo: string | null };
  reportInfo: { term: number; year: string; closingDate: string; openingDate: string; title: string };
  student: { name: string; admNo: string; form: string; vap: string; photoUrl?: string };
  stats: { mean: string; totalMarks: string; totalPoints: string; streamPosition: string; overallPosition: string };
  performance: PerformanceRow[];
  subjectChart: { labels: string[]; studentScores: number[]; classAvgScores: number[] };
  performanceTrend: { labels: string[]; scores: number[]; title: string };
  remarks: {
    classTeacher: { name: string; comment: string };
    headTeacher:  { name: string; comment: string };
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// § 2  REPORT CONFIG  — config-driven rendering, every feature is a toggle
// ═══════════════════════════════════════════════════════════════════════════════

export type ColumnKey =
  | 'subject' | 'cat1' | 'cat2' | 'cat3' | 'endTerm'
  | 'grade'   | 'mean' | 'dev'  | 'rank' | 'comment' | 'teacher';

export interface ReportConfig {
  // ── Feature toggles ─────────────────────────────────────────────────────
  showPhoto:        boolean;   // student photo / person-icon placeholder
  showSchoolCrest:  boolean;   // crest in header
  showTrend:        boolean;   // performance-over-time chart
  showSubjectChart: boolean;   // student-vs-class line chart in info row
  showQR:           boolean;   // QR code in footer
  showRemarks:      boolean;   // class teacher / principal remarks

  // ── Table column control ────────────────────────────────────────────────
  columns: ColumnKey[];        // ordered list of columns to show

  // ── Branding ────────────────────────────────────────────────────────────
  motto:     string;
  schoolLogoBuffer?: Buffer;   // PNG/JPEG logo supplied externally

  // ── Metadata ────────────────────────────────────────────────────────────
  showReportId:      boolean;
  showGeneratedDate: boolean;

  // ── Sizing helpers ──────────────────────────────────────────────────────
  tableRowHeight:  number;   // pt per subject row  (default 13.5)
  headerHeight:    number;   // pt (default 64)
}

export const DEFAULT_CONFIG: ReportConfig = {
  showPhoto:        true,
  showSchoolCrest:  true,
  showTrend:        true,
  showSubjectChart: true,
  showQR:           true,
  showRemarks:      true,
  columns: ['subject','cat1','cat2','endTerm','grade','mean','dev','rank','comment','teacher'],
  motto:            'Excellence Through Knowledge',
  showReportId:      true,
  showGeneratedDate: true,
  tableRowHeight:   13.5,
  headerHeight:     64,
};

// ═══════════════════════════════════════════════════════════════════════════════
// § 3  THEME SYSTEM
// ═══════════════════════════════════════════════════════════════════════════════

export interface ColorPalette {
  // Brand
  primary: string;      primaryDark: string;   primaryLight: string;
  primarySubtle: string; primaryMid: string;
  // Surfaces
  headerBg: string;     pageBg: string;
  surface: string;      surfaceAlt: string;
  // Borders
  border: string;       borderStrong: string;  borderLight: string;
  // Text
  text: string;         textMuted: string;     textLight: string;
  textOnPrimary: string;
  // Grades (text colour — no badge background)
  gradeEE: string;  gradeME: string;  gradeBE: string;  gradeAE: string;
  positiveText: string;  negativeText: string;
  // Charts
  chartStudent: string;  chartClass: string;
  chartFill: string;     // low-opacity area-fill under student line
  chartBar: string;      chartBarActive: string;  chartLine: string;
  chartGrid: string;
  // Accent stripe (title bar)
  accentBar: string;
}

export interface TypographyConfig {
  regular: string;  bold: string;
  h1: number; h2: number; h3: number;
  body: number; small: number; tiny: number; micro: number;
  label: number;
  tableHead: number;  tableBody: number;
}

export interface Theme {
  name:       string;
  colors:     ColorPalette;
  typography: TypographyConfig;
  spacing:    { xs:number; sm:number; md:number; lg:number; xl:number };
  radii:      { sm:number; md:number; lg:number };
  grid:       number;
}

// ── Shared base ───────────────────────────────────────────────────────────────
const BASE_TYPO: TypographyConfig = {
  regular: 'Helvetica', bold: 'Helvetica-Bold',
  h1: 15, h2: 10, h3: 10, body: 8.5, small: 7.5, tiny: 6.5, micro: 5.5, label: 6,
  tableHead: 6.5, tableBody: 7.5,
};
const BASE_SP = { xs:2, sm:4, md:8, lg:14, xl:20 };
const BASE_R  = { sm:3, md:6, lg:10 };

// ── 10 built-in themes ────────────────────────────────────────────────────────

export const themes: Record<string, Theme> = {

  // 1. Forest — deep green
  forest: {
    name: 'forest', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
      primary:'#2d6a4f',      primaryDark:'#1b4332',   primaryLight:'#52b788',
      primaryMid:'#40916c',   primarySubtle:'#d8f3dc',
      headerBg:'#ffffff',     pageBg:'#fdfdfd',
      surface:'#ffffff',      surfaceAlt:'#f4faf6',
      border:'#cde6d5',       borderStrong:'#2d6a4f',  borderLight:'#e8f5ec',
      text:'#1b2e25',         textMuted:'#4a6856',     textLight:'#8ab59a',
      textOnPrimary:'#ffffff',
      gradeEE:'#1b4332',      gradeME:'#1a6eb0',   gradeBE:'#b36a00',   gradeAE:'#b30000',
      positiveText:'#1b4332', negativeText:'#b30000',
      chartStudent:'#2d6a4f', chartClass:'#a0b8aa',
      chartFill:'#40916c22',  chartBar:'#74c69d',   chartBarActive:'#2d6a4f',
      chartLine:'#1b4332',    chartGrid:'#d8f3dc',  accentBar:'#2d6a4f',
    },
  },

  // 2. Royal — sapphire blue
  royal: {
    name:'royal', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
      primary:'#1565c0',      primaryDark:'#0d47a1',   primaryLight:'#42a5f5',
      primaryMid:'#1976d2',   primarySubtle:'#e3f2fd',
      headerBg:'#ffffff',     pageBg:'#fdfdfd',
      surface:'#ffffff',      surfaceAlt:'#f0f7ff',
      border:'#bbdefb',       borderStrong:'#1565c0',  borderLight:'#e8f3ff',
      text:'#0a1929',         textMuted:'#405f8a',     textLight:'#7da4c8',
      textOnPrimary:'#ffffff',
      gradeEE:'#1b5e20',      gradeME:'#1565c0',   gradeBE:'#e65100',   gradeAE:'#b71c1c',
      positiveText:'#1565c0', negativeText:'#b71c1c',
      chartStudent:'#1565c0', chartClass:'#90bad0',
      chartFill:'#1976d222',  chartBar:'#64b5f6',   chartBarActive:'#1565c0',
      chartLine:'#0d47a1',    chartGrid:'#bbdefb',  accentBar:'#1565c0',
    },
  },

  // 3. Maroon — academic plum
  maroon: {
    name:'maroon', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
      primary:'#7b1fa2',      primaryDark:'#4a148c',   primaryLight:'#ce93d8',
      primaryMid:'#8e24aa',   primarySubtle:'#f3e5f5',
      headerBg:'#ffffff',     pageBg:'#fdfdfd',
      surface:'#ffffff',      surfaceAlt:'#faf4fd',
      border:'#e1bee7',       borderStrong:'#7b1fa2',  borderLight:'#f3eaf7',
      text:'#1a0a2e',         textMuted:'#6a3f80',     textLight:'#b08ec0',
      textOnPrimary:'#ffffff',
      gradeEE:'#1b5e20',      gradeME:'#1565c0',   gradeBE:'#e65100',   gradeAE:'#b71c1c',
      positiveText:'#7b1fa2', negativeText:'#b71c1c',
      chartStudent:'#7b1fa2', chartClass:'#c4a0d0',
      chartFill:'#8e24aa22',  chartBar:'#ba68c8',   chartBarActive:'#7b1fa2',
      chartLine:'#4a148c',    chartGrid:'#e1bee7',  accentBar:'#7b1fa2',
    },
  },

  // 4. Midnight — dark
  midnight: {
    name:'midnight', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
      primary:'#4cca5a',      primaryDark:'#2ea83a',   primaryLight:'#80e88a',
      primaryMid:'#3db847',   primarySubtle:'#1a2e1b',
      headerBg:'#141414',     pageBg:'#0f0f0f',
      surface:'#1a1a1a',      surfaceAlt:'#222222',
      border:'#2e2e2e',       borderStrong:'#4cca5a',  borderLight:'#252525',
      text:'#e8e8e8',         textMuted:'#9a9a9a',     textLight:'#5a5a5a',
      textOnPrimary:'#0f0f0f',
      gradeEE:'#4cca5a',      gradeME:'#60b0f0',   gradeBE:'#ffd060',   gradeAE:'#ff6060',
      positiveText:'#4cca5a', negativeText:'#ff6060',
      chartStudent:'#4cca5a', chartClass:'#555555',
      chartFill:'#4cca5a1a',  chartBar:'#2ea83a',   chartBarActive:'#4cca5a',
      chartLine:'#80e88a',    chartGrid:'#252525',  accentBar:'#4cca5a',
    },
  },

  // 5. Amber — warm gold
  amber: {
    name:'amber', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
      primary:'#b45309',      primaryDark:'#78350f',   primaryLight:'#f59e0b',
      primaryMid:'#d97706',   primarySubtle:'#fef3c7',
      headerBg:'#fffbf0',     pageBg:'#fffdf5',
      surface:'#ffffff',      surfaceAlt:'#fffaeb',
      border:'#fde68a',       borderStrong:'#b45309',  borderLight:'#fef9e0',
      text:'#1c0a00',         textMuted:'#785024',     textLight:'#c4a060',
      textOnPrimary:'#ffffff',
      gradeEE:'#065f46',      gradeME:'#1d4ed8',   gradeBE:'#b45309',   gradeAE:'#b91c1c',
      positiveText:'#78350f', negativeText:'#b91c1c',
      chartStudent:'#b45309', chartClass:'#d4b070',
      chartFill:'#d9770622',  chartBar:'#fbbf24',   chartBarActive:'#b45309',
      chartLine:'#78350f',    chartGrid:'#fde68a',  accentBar:'#d97706',
    },
  },

  // 6. Ocean — teal/cyan
  ocean: {
    name:'ocean', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
      primary:'#0e7490',      primaryDark:'#164e63',   primaryLight:'#22d3ee',
      primaryMid:'#0891b2',   primarySubtle:'#ecfeff',
      headerBg:'#f0fbff',     pageBg:'#f8fdff',
      surface:'#ffffff',      surfaceAlt:'#f0fdff',
      border:'#a5f3fc',       borderStrong:'#0e7490',  borderLight:'#e0faff',
      text:'#082f49',         textMuted:'#2c6e85',     textLight:'#7ec8d8',
      textOnPrimary:'#ffffff',
      gradeEE:'#065f46',      gradeME:'#1d4ed8',   gradeBE:'#b45309',   gradeAE:'#b91c1c',
      positiveText:'#0e7490', negativeText:'#b91c1c',
      chartStudent:'#0e7490', chartClass:'#88c8d8',
      chartFill:'#0891b222',  chartBar:'#67e8f9',   chartBarActive:'#0e7490',
      chartLine:'#164e63',    chartGrid:'#a5f3fc',  accentBar:'#0891b2',
    },
  },

  // 7. Slate — cool grey-blue
  slate: {
    name:'slate', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
      primary:'#334155',      primaryDark:'#1e293b',   primaryLight:'#64748b',
      primaryMid:'#475569',   primarySubtle:'#f1f5f9',
      headerBg:'#f8fafc',     pageBg:'#f8fafc',
      surface:'#ffffff',      surfaceAlt:'#f8fafc',
      border:'#cbd5e1',       borderStrong:'#334155',  borderLight:'#e2e8f0',
      text:'#0f172a',         textMuted:'#475569',     textLight:'#94a3b8',
      textOnPrimary:'#ffffff',
      gradeEE:'#065f46',      gradeME:'#1d4ed8',   gradeBE:'#92400e',   gradeAE:'#991b1b',
      positiveText:'#1e293b', negativeText:'#991b1b',
      chartStudent:'#334155', chartClass:'#94a3b8',
      chartFill:'#47556922',  chartBar:'#94a3b8',   chartBarActive:'#334155',
      chartLine:'#1e293b',    chartGrid:'#e2e8f0',  accentBar:'#475569',
    },
  },

  // 8. Rose — warm pink
  rose: {
    name:'rose', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
      primary:'#be185d',      primaryDark:'#831843',   primaryLight:'#f472b6',
      primaryMid:'#db2777',   primarySubtle:'#fdf2f8',
      headerBg:'#fff9fb',     pageBg:'#fff9fb',
      surface:'#ffffff',      surfaceAlt:'#fdf4f9',
      border:'#fbcfe8',       borderStrong:'#be185d',  borderLight:'#fce7f3',
      text:'#1a0510',         textMuted:'#8f3060',     textLight:'#d080a0',
      textOnPrimary:'#ffffff',
      gradeEE:'#065f46',      gradeME:'#1d4ed8',   gradeBE:'#92400e',   gradeAE:'#991b1b',
      positiveText:'#be185d', negativeText:'#991b1b',
      chartStudent:'#be185d', chartClass:'#e0a0c0',
      chartFill:'#db277722',  chartBar:'#f9a8d4',   chartBarActive:'#be185d',
      chartLine:'#831843',    chartGrid:'#fbcfe8',  accentBar:'#db2777',
    },
  },

  // 9. Indigo — deep blue-violet
  indigo: {
    name:'indigo', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
      primary:'#3730a3',      primaryDark:'#1e1b4b',   primaryLight:'#818cf8',
      primaryMid:'#4338ca',   primarySubtle:'#eef2ff',
      headerBg:'#f8f8ff',     pageBg:'#f8f8ff',
      surface:'#ffffff',      surfaceAlt:'#f0f0ff',
      border:'#c7d2fe',       borderStrong:'#3730a3',  borderLight:'#e8ebff',
      text:'#0c0a2e',         textMuted:'#3d3a80',     textLight:'#8080d0',
      textOnPrimary:'#ffffff',
      gradeEE:'#065f46',      gradeME:'#1d4ed8',   gradeBE:'#92400e',   gradeAE:'#991b1b',
      positiveText:'#3730a3', negativeText:'#991b1b',
      chartStudent:'#3730a3', chartClass:'#a0a0d8',
      chartFill:'#4338ca22',  chartBar:'#a5b4fc',   chartBarActive:'#3730a3',
      chartLine:'#1e1b4b',    chartGrid:'#c7d2fe',  accentBar:'#4338ca',
    },
  },

  // 10. Terracotta — warm earthy
  terracotta: {
    name:'terracotta', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
      primary:'#9f4520',      primaryDark:'#65270e',   primaryLight:'#de7855',
      primaryMid:'#c1502a',   primarySubtle:'#fdf0eb',
      headerBg:'#fffaf7',     pageBg:'#fffaf7',
      surface:'#ffffff',      surfaceAlt:'#fdf5f0',
      border:'#f4c4b0',       borderStrong:'#9f4520',  borderLight:'#fae8df',
      text:'#1c0800',         textMuted:'#7a3520',     textLight:'#c08060',
      textOnPrimary:'#ffffff',
      gradeEE:'#065f46',      gradeME:'#1d4ed8',   gradeBE:'#92400e',   gradeAE:'#991b1b',
      positiveText:'#9f4520', negativeText:'#991b1b',
      chartStudent:'#9f4520', chartClass:'#d0a090',
      chartFill:'#c1502a22',  chartBar:'#e8a080',   chartBarActive:'#9f4520',
      chartLine:'#65270e',    chartGrid:'#f4c4b0',  accentBar:'#c1502a',
    },
  },
  // ── 11. Navy White — Classic Kenyan secondary uniform
    navyWhite: {
    name:'navyWhite', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#1e3a5f',      primaryDark:'#0f1f33',   primaryLight:'#3b82f6',
        primaryMid:'#2563eb',   primarySubtle:'#dbeafe',
        headerBg:'#ffffff',     pageBg:'#fdfdfd',
        surface:'#ffffff',      surfaceAlt:'#f8fafc',
        border:'#bfdbfe',       borderStrong:'#1e3a5f',  borderLight:'#e0e7ff',
        text:'#0f172a',         textMuted:'#475569',     textLight:'#94a3b8',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#1e40af',   gradeBE:'#b45309',   gradeAE:'#991b1b',
        positiveText:'#166534', negativeText:'#991b1b',
        chartStudent:'#1e3a5f', chartClass:'#93c5fd',
        chartFill:'#2563eb22',  chartBar:'#60a5fa',   chartBarActive:'#1e3a5f',
        chartLine:'#0f1f33',    chartGrid:'#bfdbfe',  accentBar:'#1e3a5f',
    },
    },

    // ── 12. Green Khaki — Primary school classic
    greenKhaki: {
    name:'greenKhaki', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#2d5016',      primaryDark:'#1a330a',   primaryLight:'#6b9e4c',
        primaryMid:'#4a7c2e',   primarySubtle:'#e8f4d9',
        headerBg:'#fffef9',     pageBg:'#fdfdf9',
        surface:'#ffffff',      surfaceAlt:'#f9fbf3',
        border:'#c8e6a8',       borderStrong:'#2d5016',  borderLight:'#e8f5d9',
        text:'#1a2e0f',         textMuted:'#4a6b35',     textLight:'#8aaf6a',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#1e40af',   gradeBE:'#b45309',   gradeAE:'#991b1b',
        positiveText:'#2d5016', negativeText:'#991b1b',
        chartStudent:'#2d5016', chartClass:'#a8d18a',
        chartFill:'#4a7c2e22',  chartBar:'#7cb342',   chartBarActive:'#2d5016',
        chartLine:'#1a330a',    chartGrid:'#c8e6a8',  accentBar:'#4a7c2e',
    },
    },

    // ── 13. Burgundy Grey — Modern prestige
    burgundyGrey: {
    name:'burgundyGrey', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#6d071a',      primaryDark:'#3d030f',   primaryLight:'#c41e3a',
        primaryMid:'#9b1c2e',   primarySubtle:'#fde8ec',
        headerBg:'#f8f9fa',     pageBg:'#fdfdfd',
        surface:'#ffffff',      surfaceAlt:'#f8f9fa',
        border:'#e2c4cf',       borderStrong:'#6d071a',  borderLight:'#f0e6ea',
        text:'#1a0a0f',         textMuted:'#6b3a44',     textLight:'#b08a94',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#1e40af',   gradeBE:'#b45309',   gradeAE:'#6d071a',
        positiveText:'#6d071a', negativeText:'#991b1b',
        chartStudent:'#6d071a', chartClass:'#d4a0a8',
        chartFill:'#9b1c2e22',  chartBar:'#c94b5c',   chartBarActive:'#6d071a',
        chartLine:'#3d030f',    chartGrid:'#e2c4cf',  accentBar:'#9b1c2e',
    },
    },

    // ── 14. Forest White — Eco-focused schools
    forestWhite: {
    name:'forestWhite', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#0b6623',      primaryDark:'#063d15',   primaryLight:'#4caf50',
        primaryMid:'#2e7d32',   primarySubtle:'#e8f5e9',
        headerBg:'#ffffff',     pageBg:'#f9fdf9',
        surface:'#ffffff',      surfaceAlt:'#f1f9f1',
        border:'#c8e6c9',       borderStrong:'#0b6623',  borderLight:'#dcedc8',
        text:'#0a2e15',         textMuted:'#3d6b45',     textLight:'#7fa98a',
        textOnPrimary:'#ffffff',
        gradeEE:'#0b6623',      gradeME:'#1e40af',   gradeBE:'#b45309',   gradeAE:'#991b1b',
        positiveText:'#0b6623', negativeText:'#991b1b',
        chartStudent:'#0b6623', chartClass:'#a5d6a7',
        chartFill:'#2e7d3222',  chartBar:'#66bb6a',   chartBarActive:'#0b6623',
        chartLine:'#063d15',    chartGrid:'#c8e6c9',  accentBar:'#2e7d32',
    },
    },

    // ── 15. Charcoal Orange — Technical/Vocational
    charcoalOrange: {
    name:'charcoalOrange', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#36454f',      primaryDark:'#1f2833',   primaryLight:'#6b7c8a',
        primaryMid:'#4a5a6a',   primarySubtle:'#e8ebef',
        headerBg:'#f8f9fa',     pageBg:'#fdfdfd',
        surface:'#ffffff',      surfaceAlt:'#f8f9fa',
        border:'#b0bec5',       borderStrong:'#36454f',  borderLight:'#dfe6e9',
        text:'#0f1419',         textMuted:'#4a5a6a',     textLight:'#8a9aa9',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#1e40af',   gradeBE:'#ff8c00',   gradeAE:'#991b1b',
        positiveText:'#ff8c00', negativeText:'#991b1b',
        chartStudent:'#36454f', chartClass:'#90a4ae',
        chartFill:'#4a5a6a22',  chartBar:'#78909c',   chartBarActive:'#ff8c00',
        chartLine:'#1f2833',    chartGrid:'#b0bec5',  accentBar:'#ff8c00',
    },
    },

    // ── 16. Purple Silver — Girls' schools elegance
    purpleSilver: {
    name:'purpleSilver', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#6a0dad',      primaryDark:'#3d0a66',   primaryLight:'#ba68c8',
        primaryMid:'#8e24aa',   primarySubtle:'#f3e5f5',
        headerBg:'#fff9fc',     pageBg:'#fdfdfd',
        surface:'#ffffff',      surfaceAlt:'#faf4fd',
        border:'#d4b8e0',       borderStrong:'#6a0dad',  borderLight:'#e8d4f0',
        text:'#1a0a2e',         textMuted:'#6a3f80',     textLight:'#b08ec0',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#6a0dad',   gradeBE:'#b45309',   gradeAE:'#991b1b',
        positiveText:'#6a0dad', negativeText:'#991b1b',
        chartStudent:'#6a0dad', chartClass:'#c4a0d8',
        chartFill:'#8e24aa22',  chartBar:'#ab47bc',   chartBarActive:'#6a0dad',
        chartLine:'#3d0a66',    chartGrid:'#d4b8e0',  accentBar:'#8e24aa',
    },
    },

    // ── 17. Teal Cream — Coastal schools vibe
    tealCream: {
    name:'tealCream', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#008080',      primaryDark:'#004d4d',   primaryLight:'#4db6ac',
        primaryMid:'#009999',   primarySubtle:'#e0f7f6',
        headerBg:'#fffdf9',     pageBg:'#fdfdf9',
        surface:'#ffffff',      surfaceAlt:'#f9fbf9',
        border:'#b2dfdb',       borderStrong:'#008080',  borderLight:'#c8e8e5',
        text:'#0a2e2e',         textMuted:'#3d6b6b',     textLight:'#7fa9a9',
        textOnPrimary:'#ffffff',
        gradeEE:'#008080',      gradeME:'#1e40af',   gradeBE:'#b45309',   gradeAE:'#991b1b',
        positiveText:'#008080', negativeText:'#991b1b',
        chartStudent:'#008080', chartClass:'#80cbc4',
        chartFill:'#00999922',  chartBar:'#26a69a',   chartBarActive:'#008080',
        chartLine:'#004d4d',    chartGrid:'#b2dfdb',  accentBar:'#009999',
    },
    },

    // ── 18. Crimson White — Traditional academic
    crimsonWhite: {
    name:'crimsonWhite', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#dc143c',      primaryDark:'#8b0a26',   primaryLight:'#f46a7a',
        primaryMid:'#e63946',   primarySubtle:'#fde8eb',
        headerBg:'#ffffff',     pageBg:'#fdfdfd',
        surface:'#ffffff',      surfaceAlt:'#fef4f5',
        border:'#f0c4c8',       borderStrong:'#dc143c',  borderLight:'#f8e0e3',
        text:'#1a050a',         textMuted:'#7a3a44',     textLight:'#c08a94',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#1e40af',   gradeBE:'#b45309',   gradeAE:'#dc143c',
        positiveText:'#dc143c', negativeText:'#991b1b',
        chartStudent:'#dc143c', chartClass:'#f0a0a8',
        chartFill:'#e6394622',  chartBar:'#ef5350',   chartBarActive:'#dc143c',
        chartLine:'#8b0a26',    chartGrid:'#f0c4c8',  accentBar:'#e63946',
    },
    },

    // ── 19. Pan-African — Green/Yellow/Red heritage
    panAfrican: {
    name:'panAfrican', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#009e49',      primaryDark:'#006633',   primaryLight:'#4caf50',
        primaryMid:'#2e7d32',   primarySubtle:'#e8f5e9',
        headerBg:'#fffdf9',     pageBg:'#fdfdf9',
        surface:'#ffffff',      surfaceAlt:'#f9fbf3',
        border:'#c8e6c9',       borderStrong:'#009e49',  borderLight:'#dcedc8',
        text:'#0a2e15',         textMuted:'#3d6b45',     textLight:'#7fa98a',
        textOnPrimary:'#ffffff',
        gradeEE:'#009e49',      gradeME:'#fcd116',   gradeBE:'#ce1126',   gradeAE:'#1a1a1a',
        positiveText:'#009e49', negativeText:'#ce1126',
        chartStudent:'#009e49', chartClass:'#a5d6a7',
        chartFill:'#2e7d3222',  chartBar:'#66bb6a',   chartBarActive:'#009e49',
        chartLine:'#006633',    chartGrid:'#c8e6c9',  accentBar:'#fcd116',
    },
    },

    // ── 20. Maasai Red — Inspired by shuka
    maasaiRed: {
    name:'maasaiRed', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#c41e3a',      primaryDark:'#7a1324',   primaryLight:'#e57373',
        primaryMid:'#d32f2f',   primarySubtle:'#fce4e6',
        headerBg:'#fff9f9',     pageBg:'#fdf9f9',
        surface:'#ffffff',      surfaceAlt:'#fef4f4',
        border:'#efcdd1',       borderStrong:'#c41e3a',  borderLight:'#f8d9db',
        text:'#1a050a',         textMuted:'#7a3a44',     textLight:'#c08a94',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#1e40af',   gradeBE:'#b45309',   gradeAE:'#c41e3a',
        positiveText:'#c41e3a', negativeText:'#991b1b',
        chartStudent:'#c41e3a', chartClass:'#ef9a9a',
        chartFill:'#d32f2f22',  chartBar:'#e57373',   chartBarActive:'#c41e3a',
        chartLine:'#7a1324',    chartGrid:'#efcdd1',  accentBar:'#d32f2f',
    },
    },

    // ── 21. Savannah Gold — Warm earthy African
    savannahGold: {
    name:'savannahGold', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#d4a017',      primaryDark:'#8b6914',   primaryLight:'#f9c74f',
        primaryMid:'#e6b422',   primarySubtle:'#fef7e0',
        headerBg:'#fffdf5',     pageBg:'#fffdf5',
        surface:'#ffffff',      surfaceAlt:'#fffaeb',
        border:'#f9e0a8',       borderStrong:'#d4a017',  borderLight:'#fde9c8',
        text:'#1c0a00',         textMuted:'#785024',     textLight:'#c4a060',
        textOnPrimary:'#000000',
        gradeEE:'#166534',      gradeME:'#1e40af',   gradeBE:'#d4a017',   gradeAE:'#991b1b',
        positiveText:'#d4a017', negativeText:'#991b1b',
        chartStudent:'#d4a017', chartClass:'#f9d97a',
        chartFill:'#e6b42222',  chartBar:'#f59e0b',   chartBarActive:'#d4a017',
        chartLine:'#8b6914',    chartGrid:'#f9e0a8',  accentBar:'#e6b422',
    },
    },

    // ── 22. Ocean Blue — Indian Ocean coastal
    oceanBlue: {
    name:'oceanBlue', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#0077be',      primaryDark:'#004d7a',   primaryLight:'#4fc3f7',
        primaryMid:'#0099cc',   primarySubtle:'#e0f7fa',
        headerBg:'#f0fbff',     pageBg:'#f8fdff',
        surface:'#ffffff',      surfaceAlt:'#f0fdff',
        border:'#b3e5fc',       borderStrong:'#0077be',  borderLight:'#d4edf7',
        text:'#082f49',         textMuted:'#2c6e85',     textLight:'#7ec8d8',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#0077be',   gradeBE:'#b45309',   gradeAE:'#991b1b',
        positiveText:'#0077be', negativeText:'#991b1b',
        chartStudent:'#0077be', chartClass:'#81d4fa',
        chartFill:'#0099cc22',  chartBar:'#29b6f6',   chartBarActive:'#0077be',
        chartLine:'#004d7a',    chartGrid:'#b3e5fc',  accentBar:'#0099cc',
    },
    },

    // ── 23. Mount Kenya — Highland grey/green
    mountKenya: {
    name:'mountKenya', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#4a5866',      primaryDark:'#2a333d',   primaryLight:'#8b9a4d',
        primaryMid:'#5a6876',   primarySubtle:'#e8ebef',
        headerBg:'#f8f9fa',     pageBg:'#fdfdfd',
        surface:'#ffffff',      surfaceAlt:'#f8f9fa',
        border:'#b0bec5',       borderStrong:'#4a5866',  borderLight:'#dfe6e9',
        text:'#0f1419',         textMuted:'#4a5a6a',     textLight:'#8a9aa9',
        textOnPrimary:'#ffffff',
        gradeEE:'#8b9a4d',      gradeME:'#4a5866',   gradeBE:'#b45309',   gradeAE:'#991b1b',
        positiveText:'#8b9a4d', negativeText:'#991b1b',
        chartStudent:'#4a5866', chartClass:'#90a4ae',
        chartFill:'#5a687622',  chartBar:'#78909c',   chartBarActive:'#8b9a4d',
        chartLine:'#2a333d',    chartGrid:'#b0bec5',  accentBar:'#8b9a4d',
    },
    },

    // ── 24. Executive Black — Premium black/gold
    executiveBlack: {
    name:'executiveBlack', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#000000',      primaryDark:'#000000',   primaryLight:'#ffd700',
        primaryMid:'#1a1a1a',   primarySubtle:'#f9f5e9',
        headerBg:'#0a0a0a',     pageBg:'#0f0f0f',
        surface:'#1a1a1a',      surfaceAlt:'#222222',
        border:'#333333',       borderStrong:'#ffd700',  borderLight:'#2a2a2a',
        text:'#e8e8e8',         textMuted:'#9a9a9a',     textLight:'#5a5a5a',
        textOnPrimary:'#ffd700',
        gradeEE:'#ffd700',      gradeME:'#c0c0c0',   gradeBE:'#cd7f32',   gradeAE:'#991b1b',
        positiveText:'#ffd700', negativeText:'#ff6b6b',
        chartStudent:'#ffd700', chartClass:'#666666',
        chartFill:'#ffd70022',  chartBar:'#b8860b',   chartBarActive:'#ffd700',
        chartLine:'#ffd700',    chartGrid:'#333333',  accentBar:'#ffd700',
    },
    },

    // ── 25. Corporate Grey — Professional neutral
    corporateGrey: {
    name:'corporateGrey', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#4b5563',      primaryDark:'#1f2937',   primaryLight:'#9ca3af',
        primaryMid:'#6b7280',   primarySubtle:'#f3f4f6',
        headerBg:'#f8fafc',     pageBg:'#f8fafc',
        surface:'#ffffff',      surfaceAlt:'#f8fafc',
        border:'#d1d5db',       borderStrong:'#4b5563',  borderLight:'#e5e7eb',
        text:'#111827',         textMuted:'#4b5563',     textLight:'#9ca3af',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#1d4ed8',   gradeBE:'#b45309',   gradeAE:'#991b1b',
        positiveText:'#4b5563', negativeText:'#991b1b',
        chartStudent:'#4b5563', chartClass:'#9ca3af',
        chartFill:'#6b728022',  chartBar:'#6b7280',   chartBarActive:'#4b5563',
        chartLine:'#1f2937',    chartGrid:'#e5e7eb',  accentBar:'#6b7280',
    },
    },

    // ── 26. Clean White — Ultra-minimal
    cleanWhite: {
    name:'cleanWhite', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#1f2937',      primaryDark:'#111827',   primaryLight:'#60a5fa',
        primaryMid:'#374151',   primarySubtle:'#f3f4f6',
        headerBg:'#ffffff',     pageBg:'#ffffff',
        surface:'#ffffff',      surfaceAlt:'#f9fafb',
        border:'#e5e7eb',       borderStrong:'#1f2937',  borderLight:'#f3f4f6',
        text:'#111827',         textMuted:'#4b5563',     textLight:'#9ca3af',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#3b82f6',   gradeBE:'#f59e0b',   gradeAE:'#ef4444',
        positiveText:'#1f2937', negativeText:'#ef4444',
        chartStudent:'#1f2937', chartClass:'#9ca3af',
        chartFill:'#37415122',  chartBar:'#6b7280',   chartBarActive:'#1f2937',
        chartLine:'#111827',    chartGrid:'#e5e7eb',  accentBar:'#3b82f6',
    },
    },

    // ── 27. Soft Blue — Calming educational
    softBlue: {
    name:'softBlue', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#60a5fa',      primaryDark:'#1e40af',   primaryLight:'#bfdbfe',
        primaryMid:'#3b82f6',   primarySubtle:'#eff6ff',
        headerBg:'#f8fafc',     pageBg:'#f8fafc',
        surface:'#ffffff',      surfaceAlt:'#f0f7ff',
        border:'#bfdbfe',       borderStrong:'#3b82f6',  borderLight:'#dbeafe',
        text:'#1e293b',         textMuted:'#475569',     textLight:'#94a3b8',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#3b82f6',   gradeBE:'#f59e0b',   gradeAE:'#ef4444',
        positiveText:'#3b82f6', negativeText:'#ef4444',
        chartStudent:'#3b82f6', chartClass:'#93c5fd',
        chartFill:'#3b82f622',  chartBar:'#60a5fa',   chartBarActive:'#3b82f6',
        chartLine:'#1e40af',    chartGrid:'#bfdbfe',  accentBar:'#3b82f6',
    },
    },

    // ── 28. Gentle Green — Eco-friendly primary
    gentleGreen: {
    name:'gentleGreen', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#4ade80',      primaryDark:'#166534',   primaryLight:'#bbf7d0',
        primaryMid:'#22c55e',   primarySubtle:'#dcfce7',
        headerBg:'#f8fafc',     pageBg:'#f8fafc',
        surface:'#ffffff',      surfaceAlt:'#f0fdf4',
        border:'#bbf7d0',       borderStrong:'#22c55e',  borderLight:'#dcfce7',
        text:'#166534',         textMuted:'#4a7c59',     textLight:'#86b99a',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#3b82f6',   gradeBE:'#f59e0b',   gradeAE:'#ef4444',
        positiveText:'#166534', negativeText:'#ef4444',
        chartStudent:'#22c55e', chartClass:'#86efac',
        chartFill:'#22c55e22',  chartBar:'#4ade80',   chartBarActive:'#22c55e',
        chartLine:'#166534',    chartGrid:'#bbf7d0',  accentBar:'#22c55e',
    },
    },

    // ── 29. Sunrise Orange — Energetic youth
    sunriseOrange: {
    name:'sunriseOrange', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#f97316',      primaryDark:'#c2410c',   primaryLight:'#fdba74',
        primaryMid:'#fb923c',   primarySubtle:'#fff7ed',
        headerBg:'#fffaf0',     pageBg:'#fffdf5',
        surface:'#ffffff',      surfaceAlt:'#fffaeb',
        border:'#fed7aa',       borderStrong:'#f97316',  borderLight:'#ffedd5',
        text:'#1c0a00',         textMuted:'#785024',     textLight:'#c4a060',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#3b82f6',   gradeBE:'#f97316',   gradeAE:'#ef4444',
        positiveText:'#f97316', negativeText:'#ef4444',
        chartStudent:'#f97316', chartClass:'#fcd3a8',
        chartFill:'#fb923c22',  chartBar:'#fbbf24',   chartBarActive:'#f97316',
        chartLine:'#c2410c',    chartGrid:'#fed7aa',  accentBar:'#fb923c',
    },
    },

    // ── 30. Berry Pink — Girls' schools vibrant
    berryPink: {
    name:'berryPink', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#db2777',      primaryDark:'#831843',   primaryLight:'#f9a8d4',
        primaryMid:'#ec4899',   primarySubtle:'#fdf2f8',
        headerBg:'#fff9fb',     pageBg:'#fff9fb',
        surface:'#ffffff',      surfaceAlt:'#fdf4f9',
        border:'#fbcfe8',       borderStrong:'#db2777',  borderLight:'#fce7f3',
        text:'#1a0510',         textMuted:'#8f3060',     textLight:'#d080a0',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#3b82f6',   gradeBE:'#f59e0b',   gradeAE:'#db2777',
        positiveText:'#db2777', negativeText:'#ef4444',
        chartStudent:'#db2777', chartClass:'#f4a0c0',
        chartFill:'#ec489922',  chartBar:'#f472b6',   chartBarActive:'#db2777',
        chartLine:'#831843',    chartGrid:'#fbcfe8',  accentBar:'#ec4899',
    },
    },

    // ── 31. Electric Blue — Modern/tech schools
    electricBlue: {
    name:'electricBlue', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#3b82f6',      primaryDark:'#1e40af',   primaryLight:'#93c5fd',
        primaryMid:'#60a5fa',   primarySubtle:'#eff6ff',
        headerBg:'#f8fafc',     pageBg:'#f8fafc',
        surface:'#ffffff',      surfaceAlt:'#f0f7ff',
        border:'#bfdbfe',       borderStrong:'#3b82f6',  borderLight:'#dbeafe',
        text:'#1e293b',         textMuted:'#475569',     textLight:'#94a3b8',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#3b82f6',   gradeBE:'#f59e0b',   gradeAE:'#ef4444',
        positiveText:'#3b82f6', negativeText:'#ef4444',
        chartStudent:'#3b82f6', chartClass:'#93c5fd',
        chartFill:'#3b82f622',  chartBar:'#60a5fa',   chartBarActive:'#3b82f6',
        chartLine:'#1e40af',    chartGrid:'#bfdbfe',  accentBar:'#3b82f6',
    },
    },

    // ── 32. Lime Fresh — Primary schools vibrant
    limeFresh: {
    name:'limeFresh', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#84cc16',      primaryDark:'#4d7c0f',   primaryLight:'#bef264',
        primaryMid:'#a3e635',   primarySubtle:'#f0fdf4',
        headerBg:'#f8fafc',     pageBg:'#f8fafc',
        surface:'#ffffff',      surfaceAlt:'#f0fdf4',
        border:'#bbf7d0',       borderStrong:'#84cc16',  borderLight:'#dcfce7',
        text:'#166534',         textMuted:'#4a7c59',     textLight:'#86b99a',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#3b82f6',   gradeBE:'#84cc16',   gradeAE:'#ef4444',
        positiveText:'#84cc16', negativeText:'#ef4444',
        chartStudent:'#84cc16', chartClass:'#bef264',
        chartFill:'#a3e63522',  chartBar:'#84cc16',   chartBarActive:'#84cc16',
        chartLine:'#4d7c0f',    chartGrid:'#bbf7d0',  accentBar:'#a3e635',
    },
    },

    // ── 33. Grape Purple — Creative arts focus
    grapePurple: {
    name:'grapePurple', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#8b5cf6',      primaryDark:'#4c1d95',   primaryLight:'#c4b5fd',
        primaryMid:'#a78bfa',   primarySubtle:'#ede9fe',
        headerBg:'#f8f8ff',     pageBg:'#f8f8ff',
        surface:'#ffffff',      surfaceAlt:'#f0f0ff',
        border:'#c7d2fe',       borderStrong:'#8b5cf6',  borderLight:'#e8ebff',
        text:'#0c0a2e',         textMuted:'#3d3a80',     textLight:'#8080d0',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#8b5cf6',   gradeBE:'#f59e0b',   gradeAE:'#ef4444',
        positiveText:'#8b5cf6', negativeText:'#ef4444',
        chartStudent:'#8b5cf6', chartClass:'#a78bfa',
        chartFill:'#a78bfa22',  chartBar:'#a78bfa',   chartBarActive:'#8b5cf6',
        chartLine:'#4c1d95',    chartGrid:'#c7d2fe',  accentBar:'#a78bfa',
    },
    },

    // ── 34. Graduation Gold — Ceremonial prestige
    graduationGold: {
    name:'graduationGold', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#d4af37',      primaryDark:'#8b6914',   primaryLight:'#f9d97a',
        primaryMid:'#e6b422',   primarySubtle:'#fff9e6',
        headerBg:'#fffdf5',     pageBg:'#fffdf5',
        surface:'#ffffff',      surfaceAlt:'#fffaeb',
        border:'#f9e0a8',       borderStrong:'#d4af37',  borderLight:'#fde9c8',
        text:'#1c0a00',         textMuted:'#785024',     textLight:'#c4a060',
        textOnPrimary:'#000000',
        gradeEE:'#d4af37',      gradeME:'#ffd700',   gradeBE:'#b8860b',   gradeAE:'#8b6914',
        positiveText:'#d4af37', negativeText:'#991b1b',
        chartStudent:'#d4af37', chartClass:'#f9d97a',
        chartFill:'#e6b42222',  chartBar:'#f59e0b',   chartBarActive:'#d4af37',
        chartLine:'#8b6914',    chartGrid:'#f9e0a8',  accentBar:'#e6b422',
    },
    },

    // ── 35. Prize Day Red — Awards & recognition
    prizeDayRed: {
    name:'prizeDayRed', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#b91c1c',      primaryDark:'#7f1d1d',   primaryLight:'#fca5a5',
        primaryMid:'#dc2626',   primarySubtle:'#fef2f2',
        headerBg:'#fff9f9',     pageBg:'#fdf9f9',
        surface:'#ffffff',      surfaceAlt:'#fef4f4',
        border:'#fecaca',       borderStrong:'#b91c1c',  borderLight:'#fee2e2',
        text:'#1a050a',         textMuted:'#7a3a44',     textLight:'#c08a94',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#3b82f6',   gradeBE:'#f59e0b',   gradeAE:'#b91c1c',
        positiveText:'#b91c1c', negativeText:'#ef4444',
        chartStudent:'#b91c1c', chartClass:'#fca5a5',
        chartFill:'#dc262622',  chartBar:'#ef4444',   chartBarActive:'#b91c1c',
        chartLine:'#7f1d1d',    chartGrid:'#fecaca',  accentBar:'#dc2626',
    },
    },

    // ── 36. Sports Day Green — Athletics & activity
    sportsDayGreen: {
    name:'sportsDayGreen', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#166534',      primaryDark:'#14532d',   primaryLight:'#86efac',
        primaryMid:'#22c55e',   primarySubtle:'#dcfce7',
        headerBg:'#f8fafc',     pageBg:'#f8fafc',
        surface:'#ffffff',      surfaceAlt:'#f0fdf4',
        border:'#bbf7d0',       borderStrong:'#166534',  borderLight:'#dcfce7',
        text:'#166534',         textMuted:'#4a7c59',     textLight:'#86b99a',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#3b82f6',   gradeBE:'#f59e0b',   gradeAE:'#ef4444',
        positiveText:'#166534', negativeText:'#ef4444',
        chartStudent:'#166534', chartClass:'#86efac',
        chartFill:'#22c55e22',  chartBar:'#4ade80',   chartBarActive:'#166534',
        chartLine:'#14532d',    chartGrid:'#bbf7d0',  accentBar:'#22c55e',
    },
    },

    // ── 37. Cultural Day Multi — Festive heritage
    culturalDay: {
    name:'culturalDay', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#7c3aed',      primaryDark:'#4c1d95',   primaryLight:'#a78bfa',
        primaryMid:'#8b5cf6',   primarySubtle:'#ede9fe',
        headerBg:'#f8f8ff',     pageBg:'#f8f8ff',
        surface:'#ffffff',      surfaceAlt:'#f0f0ff',
        border:'#c7d2fe',       borderStrong:'#7c3aed',  borderLight:'#e8ebff',
        text:'#0c0a2e',         textMuted:'#3d3a80',     textLight:'#8080d0',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#7c3aed',   gradeBE:'#f59e0b',   gradeAE:'#ef4444',
        positiveText:'#7c3aed', negativeText:'#ef4444',
        chartStudent:'#7c3aed', chartClass:'#a78bfa',
        chartFill:'#8b5cf622',  chartBar:'#a78bfa',   chartBarActive:'#7c3aed',
        chartLine:'#4c1d95',    chartGrid:'#c7d2fe',  accentBar:'#f59e0b',
    },
    },

    // ── 38. Founders Day Navy — Heritage & tradition
    foundersDay: {
    name:'foundersDay', grid:2, typography: BASE_TYPO, spacing: BASE_SP, radii: BASE_R,
    colors: {
        primary:'#1e3a8a',      primaryDark:'#172554',   primaryLight:'#60a5fa',
        primaryMid:'#2563eb',   primarySubtle:'#dbeafe',
        headerBg:'#f8fafc',     pageBg:'#f8fafc',
        surface:'#ffffff',      surfaceAlt:'#f0f7ff',
        border:'#bfdbfe',       borderStrong:'#1e3a8a',  borderLight:'#dbeafe',
        text:'#0f172a',         textMuted:'#475569',     textLight:'#94a3b8',
        textOnPrimary:'#ffffff',
        gradeEE:'#166534',      gradeME:'#1e3a8a',   gradeBE:'#f59e0b',   gradeAE:'#ef4444',
        positiveText:'#1e3a8a', negativeText:'#ef4444',
        chartStudent:'#1e3a8a', chartClass:'#93c5fd',
        chartFill:'#2563eb22',  chartBar:'#60a5fa',   chartBarActive:'#1e3a8a',
        chartLine:'#172554',    chartGrid:'#bfdbfe',  accentBar:'#fbbf24',
    },
    },
};

export type ThemeName = keyof typeof themes;

// ═══════════════════════════════════════════════════════════════════════════════
// § 4  LAYOUT PRIMITIVES
// ═══════════════════════════════════════════════════════════════════════════════

export interface Box { x:number; y:number; w:number; h:number; }

export const snap = (n: number, grid: number): number => Math.round(n / grid) * grid;

export function inset(box: Box, t: number, r?: number, b?: number, l?: number): Box {
  const top=t, right=r??t, bot=b??t, left=l??right;
  return { x: box.x+left, y: box.y+top, w: box.w-left-right, h: box.h-top-bot };
}

export function stackV(parent: Box, gap: number, heights: number[]): Box[] {
  let y = parent.y;
  return heights.map(h => { const b:Box={x:parent.x,y,w:parent.w,h}; y+=h+gap; return b; });
}

export function stackH(parent: Box, gap: number, widths: number[]): Box[] {
  let x = parent.x;
  return widths.map(w => { const b:Box={x,y:parent.y,w,h:parent.h}; x+=w+gap; return b; });
}

export function splitH(parent: Box, n: number, gap: number): Box[] {
  const colW = (parent.w - gap*(n-1)) / n;
  return Array.from({length:n}, (_,i) => ({x:parent.x+i*(colW+gap), y:parent.y, w:colW, h:parent.h}));
}

export const midX = (b: Box) => b.x + b.w/2;
export const midY = (b: Box) => b.y + b.h/2;

// ═══════════════════════════════════════════════════════════════════════════════
// § 5  CTX  — safe, chainable PDFKit wrapper
// ═══════════════════════════════════════════════════════════════════════════════

interface TxtOpts { font?:string; size?:number; color?:string; align?:'left'|'center'|'right'; width?:number; charSpacing?:number; lineBreak?:boolean; }

class Ctx {
  constructor(public readonly doc: any, public readonly theme: Theme) {}

  s(n: number) { return snap(n, this.theme.grid); }

  scope(fn: (ctx: Ctx) => void): this {
    this.doc.save(); fn(this); this.doc.restore(); return this;
  }
  clip(box: Box, fn: (ctx: Ctx) => void): this {
    return this.scope(ctx => { ctx.doc.rect(box.x,box.y,box.w,box.h).clip(); fn(ctx); });
  }

  // ── Shapes ──────────────────────────────────────────────────────────────────
  fillRect(box: Box, color: string, radius=0): this {
    if (radius>0) this.doc.roundedRect(box.x,box.y,box.w,box.h,radius).fill(color);
    else          this.doc.rect(box.x,box.y,box.w,box.h).fill(color);
    return this;
  }
  fillRectAlpha(box: Box, color: string, alpha: number, radius=0): this {
    return this.scope(c => { c.doc.opacity(alpha); c.fillRect(box,color,radius); });
  }
  strokeRect(box: Box, color: string, lw=0.5, radius=0): this {
    this.doc.lineWidth(lw).strokeColor(color);
    if (radius>0) this.doc.roundedRect(box.x,box.y,box.w,box.h,radius).stroke();
    else          this.doc.rect(box.x,box.y,box.w,box.h).stroke();
    return this;
  }

  // ── Lines ───────────────────────────────────────────────────────────────────
  hline(y:number, x1:number, x2:number, color:string, lw=0.5): this {
    this.doc.lineWidth(lw).strokeColor(color).moveTo(x1,y).lineTo(x2,y).stroke(); return this;
  }
  vline(x:number, y1:number, y2:number, color:string, lw=0.5): this {
    this.doc.lineWidth(lw).strokeColor(color).moveTo(x,y1).lineTo(x,y2).stroke(); return this;
  }

  borderBottom(box:Box, color:string, lw=0.5) { return this.hline(box.y+box.h, box.x, box.x+box.w, color, lw); }
  borderTop   (box:Box, color:string, lw=0.5) { return this.hline(box.y,       box.x, box.x+box.w, color, lw); }
  borderRight (box:Box, color:string, lw=0.5) { return this.vline(box.x+box.w, box.y, box.y+box.h, color, lw); }
  borderLeft  (box:Box, color:string, lw=0.5) { return this.vline(box.x,       box.y, box.y+box.h, color, lw); }

  // ── Polyline ─────────────────────────────────────────────────────────────────
  polyline(pts: [number,number][], color:string, lw:number, dashed=false): this {
    if (pts.length<2) return this;
    this.doc.save().lineWidth(lw).strokeColor(color).lineCap('round').lineJoin('round');
    if (dashed) this.doc.dash(2,{space:2});
    this.doc.moveTo(pts[0][0],pts[0][1]);
    pts.slice(1).forEach(([x,y]) => this.doc.lineTo(x,y));
    this.doc.stroke();
    if (dashed) this.doc.undash();
    this.doc.restore();
    return this;
  }

  // ── Dot ─────────────────────────────────────────────────────────────────────
  dot(cx:number, cy:number, r:number, color:string, strokeColor?:string): this {
    this.doc.circle(cx,cy,r).fill(color);
    if (strokeColor) this.doc.circle(cx,cy,r).lineWidth(0.5).strokeColor(strokeColor).stroke();
    return this;
  }

  // ── Text ─────────────────────────────────────────────────────────────────────
  text(str:string, x:number, y:number, opts:TxtOpts={}): this {
    const {font,size,color,align='left',width,charSpacing,lineBreak=false} = opts;
    if (font)  this.doc.font(font);
    if (size!==undefined) this.doc.fontSize(size);
    if (color) this.doc.fillColor(color);
    const o:any = {align,lineBreak};
    if (width!==undefined)      o.width=width;
    if (charSpacing!==undefined) o.characterSpacing=charSpacing;
    this.doc.text(str, x, y, o);
    return this;
  }

  centeredText(str:string, box:Box, opts:TxtOpts={}): this {
    const {font,size,color,charSpacing} = opts;
    if (font)  this.doc.font(font);
    if (size!==undefined) this.doc.fontSize(size);
    if (color) this.doc.fillColor(color);
    const lh = this.doc.currentLineHeight();
    const ty = box.y + (box.h-lh)/2;
    const o:any = {width:box.w, align:'center', lineBreak:false};
    if (charSpacing!==undefined) o.characterSpacing=charSpacing;
    this.doc.text(str, box.x, ty, o);
    return this;
  }

  measure(str:string, font:string, size:number): number {
    this.doc.font(font).fontSize(size); return this.doc.widthOfString(str);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// § 6  MICRO-HELPERS
// ═══════════════════════════════════════════════════════════════════════════════

const decode = (s:string): string =>
  !s ? '' : s
    .replace(/&#(\d+);/g,(_,c)=>String.fromCharCode(+c))
    .replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
    .replace(/&quot;/g,'"').replace(/&#039;/g,"'");

function fit(doc:any, text:string, font:string, size:number, maxW:number): string {
  if (!text) return '';
  doc.font(font).fontSize(size);
  if (doc.widthOfString(text)<=maxW) return text;
  let t=text;
  while (t.length>1 && doc.widthOfString(t+'…')>maxW) t=t.slice(0,-1);
  return t+'…';
}

function gradeColor(grade:string, c:ColorPalette): string {
  if (!grade) return c.textMuted;
  const g=grade.toUpperCase();
  if (g.startsWith('EE')) return c.gradeEE;
  if (g.startsWith('ME')) return c.gradeME;
  if (g.startsWith('BE')) return c.gradeBE;
  return c.gradeAE;
}

const stripPct = (s:string) => parseFloat((s??'').replace('%',''))||0;

// ═══════════════════════════════════════════════════════════════════════════════
// § 7  DRAWING ATOMS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Draw a school crest/shield using PDFKit paths.
 * Centred inside `box`.  No external assets required.
 */
function drawSchoolCrest(ctx: Ctx, box: Box): void {
  const { colors: c } = ctx.theme;
  const cx = midX(box), cy = midY(box);
  const R  = Math.min(box.w, box.h) / 2;

  // Outer shield path
  ctx.doc.save();
  ctx.doc
    .moveTo(cx, cy - R)
    .lineTo(cx + R*0.85, cy - R*0.5)
    .lineTo(cx + R*0.85, cy + R*0.2)
    .quadraticCurveTo(cx + R*0.85, cy + R, cx, cy + R)
    .quadraticCurveTo(cx - R*0.85, cy + R, cx - R*0.85, cy + R*0.2)
    .lineTo(cx - R*0.85, cy - R*0.5)
    .closePath()
    .fill(c.primary);

  // Inner lighter shield
  const ir = R*0.72;
  ctx.doc
    .moveTo(cx, cy - ir)
    .lineTo(cx + ir*0.75, cy - ir*0.4)
    .lineTo(cx + ir*0.75, cy + ir*0.2)
    .quadraticCurveTo(cx + ir*0.75, cy + ir*0.9, cx, cy + ir*0.9)
    .quadraticCurveTo(cx - ir*0.75, cy + ir*0.9, cx - ir*0.75, cy + ir*0.2)
    .lineTo(cx - ir*0.75, cy - ir*0.4)
    .closePath()
    .fill(c.primaryDark);

  // Horizontal band
  ctx.doc.opacity(0.3)
    .rect(cx - R*0.72, cy - R*0.05, R*1.44, R*0.4)
    .fill(c.primaryLight);
  ctx.doc.opacity(1);

  // Star / accent
  ctx.doc.opacity(0.9).circle(cx, cy, R*0.18).fill(c.primaryLight);
  ctx.doc.opacity(1);
  ctx.doc.restore();
}

/**
 * Draw a generic person silhouette inside `box`.
 */
function drawPersonIcon(ctx: Ctx, box: Box): void {
  const { colors: c } = ctx.theme;
  const cx = midX(box);
  const headR = box.h * 0.22;
  const headCY = box.y + headR + 4;
  const bodyT  = headCY + headR + 2;

  ctx.fillRectAlpha(box, c.primary, 0.06, ctx.theme.radii.sm);
  ctx.strokeRect(box, c.border, 0.4, ctx.theme.radii.sm);

  // head
  ctx.doc.circle(cx, headCY, headR).fill(c.primaryLight);

  // body (ellipse approximation via rect + round clip)
  const bW = box.w * 0.55, bH = box.h - headCY - headR + box.y;
  ctx.doc.opacity(0.65)
    .ellipse(cx, bodyT + bH*0.3, bW/2, bH*0.45)
    .fill(c.primaryLight);
  ctx.doc.opacity(1);
}

/**
 * Generate a QR-code PNG buffer.
 * Falls back to null if the `qrcode` package is not installed.
 */
async function buildQrBuffer(url: string): Promise<Buffer|null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const QRCode = require('qrcode') as typeof import('qrcode');
    return await (QRCode as any).toBuffer(url, {
      type:'png', width:160, margin:1,
      errorCorrectionLevel:'M',
      color: { dark:'#000000', light:'#ffffff' },
    });
  } catch { return null; }
}

// ═══════════════════════════════════════════════════════════════════════════════
// § 8  CHARTS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Subject performance — area + line (student) vs dashed (class avg).
 */
function drawSubjectAreaChart(ctx: Ctx, box: Box, studentScores: number[], classScores: number[], labels: string[]): void {
  const { colors: c, typography: ty } = ctx.theme;
  const n = labels.length;
  if (n === 0) return;

  const padL=22, padR=6, padT=12, padB=18;
  const cW = box.w-padL-padR, cH = box.h-padT-padB;
  const toX = (i:number) => box.x+padL + (n>1 ? (i/(n-1))*cW : cW/2);
  const toY = (v:number) => box.y+padT + cH - (Math.min(Math.max(v,0),100)/100)*cH;
  const baseY = box.y+padT+cH;

  ctx.clip(box, () => {
    // Grid lines
    [25,50,75,100].forEach(v => ctx.hline(toY(v), box.x+padL, box.x+box.w-padR, c.chartGrid, 0.4));

    // Area fill under student line
    if (studentScores.length >= 2) {
      const pts: [number,number][] = studentScores.map((v,i)=>[toX(i),toY(v)]);
      ctx.doc.save().opacity(0.18);
      ctx.doc.moveTo(pts[0][0], baseY);
      pts.forEach(([x,y]) => ctx.doc.lineTo(x,y));
      ctx.doc.lineTo(pts[pts.length-1][0], baseY).closePath().fill(c.chartStudent);
      ctx.doc.restore();
    }

    // Class avg — dashed, subdued
    if (classScores.length >= 2) {
      ctx.polyline(classScores.map((v,i)=>[toX(i),toY(v)]), c.chartClass, 1, true);
      classScores.forEach((v,i) => ctx.dot(toX(i),toY(v),1.4,c.chartClass));
    }

    // Student — solid bold
    if (studentScores.length >= 2) {
      ctx.polyline(studentScores.map((v,i)=>[toX(i),toY(v)]), c.chartStudent, 1.5);
      studentScores.forEach((v,i) => {
        ctx.dot(toX(i),toY(v),2.5,c.chartStudent,'#ffffff');
      });
    }
  });

  // X labels
  ctx.doc.font(ty.regular).fontSize(4.5).fillColor(c.textLight);
  labels.forEach((lbl,i) => {
    ctx.doc.text(lbl, toX(i)-10, box.y+box.h-padB+2, {width:20, align:'center', lineBreak:false});
  });
  // Y labels
  ctx.doc.font(ty.regular).fontSize(4.5).fillColor(c.textLight);
  [50,100].forEach(v => {
    ctx.doc.text(String(v), box.x, toY(v)-3, {width:padL-2, align:'right', lineBreak:false});
  });
  // Legend
  ctx.dot(box.x+padL+2, box.y+padT-4, 2.5, c.chartStudent);
  ctx.doc.font(ty.regular).fontSize(5).fillColor(c.text).text('Student', box.x+padL+7, box.y+padT-7, {lineBreak:false});
  ctx.dot(box.x+padL+50, box.y+padT-4, 1.5, c.chartClass);
  ctx.doc.text('Class Avg', box.x+padL+55, box.y+padT-7, {lineBreak:false});
}

/**
 * Performance trend — rounded bars + trend line overlay.
 */
function drawTrendBarChart(ctx: Ctx, box: Box, labels: string[], scores: number[]): void {
  const { colors: c, typography: ty } = ctx.theme;
  const n = labels.length;
  if (n===0) return;

  const padL=24, padR=6, padT=10, padB=18;
  const cW=box.w-padL-padR, cH=box.h-padT-padB;
  const valid = scores.filter(v=>!isNaN(v)&&v>0);
  const minV  = Math.max(0, (valid.length ? Math.min(...valid) : 0) - 10);
  const maxV  = Math.min(100,(valid.length ? Math.max(...valid) : 100)+10);
  const range = maxV-minV||10;
  const colW  = cW/n;
  const barW  = Math.min(22, colW*0.58);
  const toY   = (v:number) => box.y+padT + cH - ((v-minV)/range)*cH;
  const barCX = (i:number) => box.x+padL + i*colW + colW/2;
  const baseY = box.y+padT+cH;

  ctx.clip(box, () => {
    // Grid
    const gridVals = [Math.round(minV+range*0.5), Math.round(maxV)];
    gridVals.forEach(v => ctx.hline(toY(v), box.x+padL, box.x+box.w-padR, c.chartGrid, 0.4));
    // Base line
    ctx.hline(baseY, box.x+padL, box.x+box.w-padR, c.border, 0.5);

    scores.forEach((v,i) => {
      const bh  = Math.max(2, ((v-minV)/range)*cH);
      const bx  = barCX(i)-barW/2;
      const isLast = i===n-1;

      // Shadow (subtle)
      ctx.doc.save().opacity(0.08);
      ctx.fillRect({x:bx+1.5, y:toY(v)+1.5, w:barW, h:bh}, '#000000', 3);
      ctx.doc.restore();

      // Bar with rounded top — simulate via roundedRect
      ctx.doc.save().opacity(isLast ? 1 : 0.72);
      ctx.fillRect({x:bx, y:toY(v), w:barW, h:bh}, isLast ? c.chartBarActive : c.chartBar, 3);
      // Highlight strip at top
      ctx.doc.opacity(isLast ? 0.3 : 0.15);
      ctx.fillRect({x:bx+2, y:toY(v)+1, w:barW-4, h:4}, '#ffffff', 2);
      ctx.doc.restore();
    });

    // Trend line
    ctx.polyline(scores.map((v,i)=>[barCX(i),toY(v)]), c.chartLine, 1.3);
    scores.forEach((v,i) => ctx.dot(barCX(i),toY(v),2.5,c.chartLine,'#ffffff'));

    // Value labels
    ctx.doc.font(ty.bold).fontSize(5).fillColor(c.chartLine);
    scores.forEach((v,i) => {
      ctx.doc.text(String(v), barCX(i)-14, toY(v)-8, {width:28, align:'center', lineBreak:false});
    });
  });

  // X-axis labels
  const labelY = box.y+box.h-padB+2;
  ctx.doc.font(ty.regular).fontSize(5).fillColor(c.textMuted);
  labels.forEach((lbl,i) => {
    const clean = decode(lbl).replace(/\\n|\n/g,' ');
    ctx.doc.text(clean, barCX(i)-15, labelY, {width:30, align:'center', lineBreak:false});
  });
  // Y labels
  ctx.doc.font(ty.regular).fontSize(4.5).fillColor(c.textLight);
  [Math.round(minV+range/2), Math.round(maxV)].forEach(v => {
    ctx.doc.text(String(v), box.x, toY(v)-3, {width:padL-2, align:'right', lineBreak:false});
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// § 9  PAGE SECTION COMPONENTS
// ═══════════════════════════════════════════════════════════════════════════════

// ── 9.1  Header ────────────────────────────────────────────────────────────────
function drawHeader(ctx: Ctx, box: Box, school: ReportData['school'], cfg: ReportConfig): void {
  const { colors: c, typography: ty, spacing: sp } = ctx.theme;
  ctx.fillRect(box, c.headerBg);
  ctx.borderBottom(box, c.border, 0.8);

  const pad = inset(box, sp.sm, sp.md);
  const crestSz = cfg.showSchoolCrest ? 44 : 0;

  // Crest (left)
  if (cfg.showSchoolCrest) {
    const crestBox: Box = { x: pad.x, y: pad.y+2, w: crestSz, h: crestSz };
    drawSchoolCrest(ctx, crestBox);
  }

  // School text (centred in remaining space)
  const textX = pad.x + (cfg.showSchoolCrest ? crestSz + sp.sm : 0);
  const textW  = pad.w - (cfg.showSchoolCrest ? crestSz + sp.sm : 0);

  ctx.text(decode(school.name), textX, pad.y + 4, {
    font: ty.bold, size: ty.h1, color: c.text, width: textW, align: 'center',
  });
  ctx.text(decode(school.address), textX, pad.y + 22, {
    font: ty.regular, size: ty.small, color: c.textMuted, width: textW, align: 'center',
  });
  ctx.text(decode(school.contact), textX, pad.y + 32, {
    font: ty.regular, size: ty.small, color: c.textMuted, width: textW, align: 'center',
  });
  // Decorative rule under contact
  const ruleY = pad.y + 43;
  const ruleW = Math.min(textW * 0.6, 200);
  const ruleX = textX + (textW - ruleW) / 2;
  ctx.hline(ruleY, ruleX, ruleX+ruleW, c.primaryLight, 0.8);
}

// ── 9.2  Title bar ─────────────────────────────────────────────────────────────
function drawTitleBar(ctx: Ctx, box: Box, data: ReportData): void {
  const { colors: c, typography: ty } = ctx.theme;
  ctx.fillRect(box, c.primary);
  // Accent stripe (top)
  ctx.fillRect({x:box.x, y:box.y, w:box.w, h:2}, c.primaryLight);
  const title = `ACADEMIC REPORT CARD  ·  ${data.student.form.toUpperCase()}  ·  ${data.reportInfo.year}  ·  TERM ${data.reportInfo.term}`;
  ctx.centeredText(decode(title), box, { font:ty.bold, size:ty.body, color:c.textOnPrimary, charSpacing:0.2 });
}

// ── 9.3  Info row — photo/fields LEFT | chart RIGHT ────────────────────────────
function drawInfoRow(ctx: Ctx, box: Box, data: ReportData, cfg: ReportConfig): void {
  const { colors: c, typography: ty, spacing: sp, radii: r } = ctx.theme;
  ctx.fillRect(box, c.surface);
  ctx.borderBottom(box, c.border, 0.6);

  // Split left (42%) | right (58%)
  const leftW = Math.floor(box.w * 0.42);
  const [leftBox, rightBox] = stackH(box, 0, [leftW, box.w - leftW]);
  ctx.borderRight(leftBox, c.border, 0.5);

  const lp = inset(leftBox, sp.sm, sp.sm, sp.sm, sp.md);

  // Photo
  if (cfg.showPhoto) {
    const photoSz = Math.min(lp.h - sp.sm, 52);
    const photoBox: Box = { x: lp.x, y: lp.y + 2, w: photoSz, h: photoSz };
    drawPersonIcon(ctx, photoBox);

    // Fields to the right of photo
    const fX = lp.x + photoSz + sp.sm;
    const fW = lp.w - photoSz - sp.sm;
    drawStudentFields(ctx, fX, lp.y, fW, data);
  } else {
    drawStudentFields(ctx, lp.x, lp.y, lp.w, data);
  }

  // Right: subject performance chart
  const rp = inset(rightBox, sp.xs, sp.sm, sp.xs, sp.sm);
  if (cfg.showSubjectChart) {
    ctx.text('Subject Performance — Student vs Class Average', rp.x, rp.y+2, {
      font: ty.bold, size: 5.5, color: c.textMuted, width: rp.w, align: 'center',
    });
    drawSubjectAreaChart(ctx, {x:rp.x, y:rp.y+10, w:rp.w, h:rp.h-10},
      data.subjectChart.studentScores, data.subjectChart.classAvgScores, data.subjectChart.labels);
  }
}

function drawStudentFields(ctx: Ctx, fx: number, fy: number, fw: number, data: ReportData): void {
  const { colors: c, typography: ty } = ctx.theme;
  const lW = 50, vW = fw - lW;
  const fields: [string,string][] = [
    ['NAME',     data.student.name.toUpperCase()],
    ['ADM NO',   data.student.admNo],
    ['GRADE',    data.student.form],
    ['STREAM',   data.stats.streamPosition],
    ['AVERAGE',  `${parseFloat(data.stats.mean).toFixed(1)}%`],
    ['TOTAL',    data.stats.totalMarks],
    ['VAP',      data.student.vap],
  ];
  const LH = 8.8;
  fields.forEach(([label, val], i) => {
    const y = fy + i * LH;
    ctx.text(label + ':', fx, y, { font:ty.bold, size:ty.label, color:c.textMuted, width:lW });
    ctx.doc.font(ty.regular).fontSize(ty.label).fillColor(c.text)
       .text(fit(ctx.doc, decode(val), ty.regular, ty.label, vW), fx+lW, y, { lineBreak: false });
  });
}

// ── 9.4  Summary stats bar ─────────────────────────────────────────────────────
function drawSummaryBar(ctx: Ctx, box: Box, data: ReportData): void {
  const { colors: c, typography: ty, spacing: sp } = ctx.theme;
  ctx.fillRect(box, c.primarySubtle);
  ctx.borderBottom(box, c.border, 0.6);
  ctx.borderTop(box, c.primaryLight, 0.6);

  const stats = [
    { label:'Mean',     value:`${parseFloat(data.stats.mean).toFixed(1)}%` },
    { label:'Total',    value: data.stats.totalMarks },
    { label:'Points',   value: data.stats.totalPoints },
    { label:'Stream',   value: data.stats.streamPosition },
    { label:'VAP',      value: data.student.vap },
    { label:'Overall',  value: data.stats.overallPosition },
  ];
  const tiles = splitH(box, stats.length, 0);
  tiles.forEach((tile, i) => {
    if (i%2===0) ctx.fillRect(tile, c.surface);
    if (i < tiles.length-1) ctx.borderRight(tile, c.borderLight, 0.4);
    const tp = inset(tile, sp.xs, 2);
    ctx.text(stats[i].label.toUpperCase(), tp.x, tp.y+2, {
      font:ty.regular, size:ty.label, color:c.textLight, width:tp.w, align:'center', charSpacing:0.15,
    });
    ctx.text(stats[i].value, tp.x, tp.y+10, {
      font:ty.bold, size:9, color:c.primaryDark, width:tp.w, align:'center',
    });
  });
}

// ── 9.5  Subjects table ────────────────────────────────────────────────────────

interface ColDef { key:string; label:string; w:number; align?:'left'|'center'|'right'; group?:'assessment'|'vsClass'; }

function buildCols(contentW: number, hasCat3: boolean, activeKeys: string[]): ColDef[] {
  const ALL: ColDef[] = [
    { key:'subject', label:'SUBJECT',  w:82, align:'left'  },
    { key:'cat1',    label:'CAT 1',    w:30, align:'center', group:'assessment' },
    { key:'cat2',    label:'CAT 2',    w:30, align:'center', group:'assessment' },
    { key:'cat3',    label:'CAT 3',    w:30, align:'center', group:'assessment' },
    { key:'endTerm', label:'END TERM', w:35, align:'center', group:'assessment' },
    { key:'grade',   label:'GRD',      w:33, align:'center' },
    { key:'mean',    label:'MEAN',     w:35, align:'center', group:'vsClass' },
    { key:'dev',     label:'DEV',      w:33, align:'center', group:'vsClass' },
    { key:'rank',    label:'RANK',     w:50, align:'center' },
    { key:'comment', label:'COMMENT',  w:0,  align:'left'   },  // dynamic width
    { key:'teacher', label:'TEACHER',  w:58, align:'left'   },
  ];
  let cols = ALL.filter(c => activeKeys.includes(c.key) && (c.key!=='cat3' || hasCat3));
  // Compute comment width from remaining space
  const fixedW = cols.filter(c=>c.w>0).reduce((s,c)=>s+c.w,0);
  const commentW = Math.max(44, contentW - fixedW);
  cols = cols.map(c => c.key==='comment' ? {...c, w:commentW} : c);
  return cols;
}

function drawSubjectsTable(ctx: Ctx, box: Box, data: ReportData, cfg: ReportConfig): void {
  const { colors: c, typography: ty } = ctx.theme;

  const hasCat3 = data.performance.some(p => p.cat3 && !['n/a','N/A','','-'].includes(p.cat3.trim()));
  const cols    = buildCols(box.w, hasCat3, cfg.columns);

  const H1 = 14, H2 = 12;   // header rows
  const RH = cfg.tableRowHeight;
  const FH = 12;             // footer row

  const colX: number[] = [];
  let cx = box.x;
  cols.forEach(col => { colX.push(cx); cx += col.w; });

  const assessIdxs = cols.map((col,i)=>col.group==='assessment'?i:-1).filter(i=>i>=0);
  const vsIdxs     = cols.map((col,i)=>col.group==='vsClass'?i:-1).filter(i=>i>=0);

  // ── Header row 1 (group labels) ──────────────────────────────────────────────
  ctx.fillRect({x:box.x, y:box.y, w:box.w, h:H1}, c.primary);

  if (assessIdxs.length) {
    const gx=colX[assessIdxs[0]], gw=assessIdxs.reduce((s,i)=>s+cols[i].w,0);
    ctx.centeredText('CONTINUOUS ASSESSMENT', {x:gx,y:box.y,w:gw,h:H1}, {font:ty.bold,size:ty.tableHead,color:c.textOnPrimary,charSpacing:0.1});
    ctx.vline(gx, box.y, box.y+H1, c.primaryMid, 0.4);
    ctx.vline(gx+gw, box.y, box.y+H1, c.primaryMid, 0.4);
  }
  if (vsIdxs.length) {
    const gx=colX[vsIdxs[0]], gw=vsIdxs.reduce((s,i)=>s+cols[i].w,0);
    ctx.centeredText('vs CLASS', {x:gx,y:box.y,w:gw,h:H1}, {font:ty.bold,size:ty.tableHead,color:c.textOnPrimary,charSpacing:0.1});
    ctx.vline(gx, box.y, box.y+H1, c.primaryMid, 0.4);
  }
  cols.forEach((col,i) => {
    if (col.group) return;
    ctx.centeredText(col.label, {x:colX[i],y:box.y,w:col.w,h:H1+H2}, {font:ty.bold,size:ty.tableHead,color:c.textOnPrimary,charSpacing:0.1});
  });

  // ── Header row 2 (sub-labels) ─────────────────────────────────────────────
  ctx.fillRect({x:box.x, y:box.y+H1, w:box.w, h:H2}, c.primaryDark);
  cols.forEach((col,i) => {
    if (!col.group) return;
    ctx.centeredText(col.label, {x:colX[i],y:box.y+H1,w:col.w,h:H2}, {font:ty.bold,size:ty.tableHead,color:c.textOnPrimary,charSpacing:0.1});
  });

  // Vertical dividers in both header rows
  colX.slice(1).forEach(x => ctx.vline(x, box.y, box.y+H1+H2, c.primaryMid, 0.3));

  // ── Data rows ─────────────────────────────────────────────────────────────
  const dataY0 = box.y+H1+H2;
  data.performance.forEach((row, ri) => {
    const ry  = dataY0 + ri*RH;
    ctx.fillRect({x:box.x,y:ry,w:box.w,h:RH}, ri%2===0 ? c.surface : c.surfaceAlt);

    const endNum    = stripPct(row.endTerm);
    const classMean = data.subjectChart.classAvgScores[ri] ?? 65;
    const dev       = endNum - classMean;
    const devStr    = `${dev>=0?'+':''}${dev.toFixed(1)}`;

    const cellMap: Record<string,{text:string; color?:string; bold?:boolean}> = {
      subject: { text: decode(row.subject), bold:true },
      cat1:    { text: row.cat1 },
      cat2:    { text: row.cat2 },
      cat3:    { text: row.cat3 },
      endTerm: { text: row.endTerm, bold:true, color: c.primaryDark },
      grade:   { text: row.grade, bold:true, color: gradeColor(row.grade, c) },
      mean:    { text: `${classMean}%` },
      dev:     { text: devStr, bold:true, color: dev>=0 ? c.positiveText : c.negativeText },
      rank:    { text: decode(row.rank) },
      comment: { text: decode(row.comment) },
      teacher: { text: decode(row.teacher) },
    };

    cols.forEach((col,ci) => {
      const cell = cellMap[col.key];
      if (!cell) return;
      const isSmall = ['comment','teacher','rank'].includes(col.key);
      const fs      = isSmall ? ty.tiny : ty.tableBody;
      const font    = cell.bold ? ty.bold : ty.regular;
      const cp      = inset({x:colX[ci],y:ry,w:col.w,h:RH}, 1.5, 2.5);
      ctx.doc.font(font).fontSize(fs).fillColor(cell.color ?? c.text)
         .text(fit(ctx.doc,cell.text,font,fs,cp.w), cp.x, cp.y,
               {width:cp.w, align:col.align??'left', lineBreak:false});
    });

    // Row bottom border (very light)
    ctx.hline(ry+RH, box.x, box.x+box.w, c.borderLight, 0.25);
    // Column dividers
    colX.slice(1).forEach(x => ctx.vline(x, ry, ry+RH, c.borderLight, 0.2));
  });

  // ── Footer row ────────────────────────────────────────────────────────────
  const footY = dataY0 + data.performance.length*RH;
  ctx.fillRect({x:box.x,y:footY,w:box.w,h:FH}, c.primarySubtle);
  ctx.hline(footY, box.x, box.x+box.w, c.borderStrong, 0.8);

  ctx.doc.font(ty.bold).fontSize(ty.tiny).fillColor(c.primaryDark)
     .text('CLASS MEAN:', box.x+4, footY+3, {width:82, lineBreak:false});
  const etIdx = cols.findIndex(col=>col.key==='endTerm');
  if (etIdx>=0) {
    ctx.doc.font(ty.bold).fontSize(ty.tableBody).fillColor(c.primaryDark)
       .text(`${parseFloat(data.stats.mean).toFixed(1)}%`, colX[etIdx], footY+2,
             {width:cols[etIdx].w, align:'center', lineBreak:false});
  }

  // ── Outer table border (crisp, single stroke) ─────────────────────────────
  const tableH = H1+H2 + data.performance.length*RH + FH;
  ctx.strokeRect({x:box.x,y:box.y,w:box.w,h:tableH}, c.border, 0.6);
  // Strong left border
  ctx.vline(box.x, box.y, box.y+tableH, c.borderStrong, 0.8);
}

// ── 9.6  Trend + Remarks + QR ─────────────────────────────────────────────────
function drawTrendRemarks(ctx: Ctx, box: Box, data: ReportData, cfg: ReportConfig, qrBuf: Buffer|null): void {
  const { colors: c, typography: ty, spacing: sp } = ctx.theme;
  ctx.fillRect(box, c.surface);
  ctx.borderBottom(box, c.border, 0.5);

  // Divide: trend chart left (55%) | remarks+QR right (45%)
  const tW = cfg.showTrend ? Math.floor(box.w * 0.55) : 0;
  const rW = box.w - tW;

  if (cfg.showTrend && tW>0) {
    const tBox: Box = { x:box.x, y:box.y, w:tW, h:box.h };
    ctx.borderRight(tBox, c.border, 0.5);
    const tp = inset(tBox, sp.sm, sp.md);
    const trendTitle = decode(data.performanceTrend.title || `${data.student.name}'s Performance Over Time`);
    ctx.text(trendTitle, tp.x, tp.y, {font:ty.bold, size:6, color:c.primaryDark, width:tp.w});
    drawTrendBarChart(ctx, {x:tp.x, y:tp.y+8, w:tp.w, h:tp.h-8},
      data.performanceTrend.labels, data.performanceTrend.scores);
  }

  // Remarks + QR
  const remBox: Box = { x: box.x+tW, y:box.y, w:rW, h:box.h };
  if (cfg.showRemarks) {
    const qrSz = cfg.showQR && qrBuf ? 46 : 0;
    const rp   = inset(remBox, sp.sm, sp.md);

    ctx.doc.font(ty.bold).fontSize(ty.small).fillColor(c.text)
       .text('Remarks & Signatures', rp.x, rp.y, {lineBreak:false});
    ctx.hline(rp.y+10, rp.x, rp.x+rp.w, c.border, 0.5);

    const entries = [
      { role:'Class Teacher', name:data.remarks.classTeacher.name, comment:decode(data.remarks.classTeacher.comment) },
      { role:'Principal',     name:data.remarks.headTeacher.name,  comment:decode(data.remarks.headTeacher.comment)  },
      { role:'Parent/Guardian', name:'', comment:'' },
    ];
    const sigW  = 55;
    const rowH  = (rp.h - 14 - sp.sm) / entries.length;
    entries.forEach(({role,name,comment},i) => {
      const ry = rp.y+14 + i*rowH;
      const rw = rp.w - sigW - sp.xs;
      ctx.doc.font(ty.bold).fontSize(5.5).fillColor(c.textMuted)
         .text(`${role}${name?` (${name})`:''}:`, rp.x, ry, {width:rw, lineBreak:false});
      if (comment) {
        ctx.doc.font(ty.regular).fontSize(5.5).fillColor(c.text)
           .text(fit(ctx.doc,comment,ty.regular,5.5,rw), rp.x, ry+8, {width:rw, lineBreak:false});
      }
      const sigX = rp.x+rp.w-sigW;
      ctx.hline(ry+18, sigX, sigX+sigW, c.border, 0.5);
      ctx.doc.font(ty.regular).fontSize(4).fillColor(c.textLight)
         .text('Signature', sigX, ry+20, {width:sigW, align:'center', lineBreak:false});
    });

    // QR code (bottom-right of remarks box)
    if (cfg.showQR && qrBuf && qrSz>0) {
      const qrX = remBox.x + remBox.w - qrSz - sp.sm;
      const qrY = remBox.y + remBox.h - qrSz - sp.sm;
      // White bg
      ctx.fillRect({x:qrX-2,y:qrY-2,w:qrSz+4,h:qrSz+4}, '#ffffff', 3);
      ctx.strokeRect({x:qrX-2,y:qrY-2,w:qrSz+4,h:qrSz+4}, c.border, 0.4, 3);
      ctx.doc.image(qrBuf, qrX, qrY, {width:qrSz, height:qrSz});
      ctx.doc.font(ty.regular).fontSize(4.5).fillColor(c.textLight)
         .text('Scan to verify', qrX-2, qrY+qrSz+2, {width:qrSz+4, align:'center', lineBreak:false});
    }
  }
}

// ── 9.7  Footer bar ────────────────────────────────────────────────────────────
function drawFooterBar(ctx: Ctx, box: Box, data: ReportData, cfg: ReportConfig): void {
  const { colors: c, typography: ty, spacing: sp } = ctx.theme;
  ctx.fillRect(box, c.primarySubtle);
  ctx.borderTop(box, c.border, 0.5);

  const datesW = 155;
  const [datesBox, infoBox] = stackH(box, 0, [datesW, box.w-datesW]);
  ctx.fillRect(datesBox, c.primary);

  const dp = inset(datesBox, sp.xs+1, sp.sm);
  ctx.text('SCHOOL DATES', dp.x, dp.y+1, {font:ty.bold, size:ty.label, color:c.textOnPrimary, charSpacing:0.5, width:dp.w});
  ctx.text(`Closing: ${data.reportInfo.closingDate}`, dp.x, dp.y+10, {font:ty.regular, size:6, color:c.textOnPrimary, width:dp.w});
  ctx.text(`Opening: ${data.reportInfo.openingDate}`, dp.x, dp.y+19, {font:ty.regular, size:6, color:c.textOnPrimary, width:dp.w});

  const ip = inset(infoBox, sp.xs+1, sp.sm);
  const lines: string[] = [];
  if (cfg.showReportId)      lines.push(`Report ID: RC-${data.reportInfo.year}-T${data.reportInfo.term}-${data.student.admNo.replace(/\//g,'-')}`);
  if (cfg.showGeneratedDate) lines.push(`Generated: ${new Date().toLocaleDateString('en-GB', {day:'2-digit',month:'short',year:'numeric'})}`);
  lines.push('This document is computer-generated and valid without a physical stamp.');
  lines.push('Powered by JalSoft ReportEngine v2 — For queries, contact the school office.');
  lines.forEach((l,i) => {
    ctx.text(l, ip.x, ip.y + i*8, {font:i<2?ty.bold:ty.regular, size:i<2?6:5.5, color:i<2?c.primaryDark:c.textLight, width:ip.w});
  });
}

// ── 9.8  Motto bar ─────────────────────────────────────────────────────────────
function drawMottoBar(ctx: Ctx, box: Box, school: ReportData['school'], cfg: ReportConfig): void {
  const { colors: c, typography: ty } = ctx.theme;
  ctx.fillRect(box, c.primaryDark);
  ctx.centeredText(`${cfg.motto}  ·  ${decode(school.name)}`, box,
    {font:ty.regular, size:5.5, color:c.primaryLight, charSpacing:0.3});
}

// ═══════════════════════════════════════════════════════════════════════════════
// § 10  PAGE LAYOUT  — dynamic, zero-overflow guarantee
// ═══════════════════════════════════════════════════════════════════════════════

const PAGE_W = 595;
const PAGE_H = 841;
const MARGIN  = 15;

interface PageLayout {
  headerBox:  Box; titleBox:  Box; infoBox: Box; summaryBox: Box;
  tableBox:   Box; trendBox:  Box; footerBox: Box; mottoBox: Box;
}

function buildPageLayout(data: ReportData, cfg: ReportConfig): PageLayout {
  const HEADER_H   = cfg.headerHeight;
  const TITLE_H    = 15;
  const INFO_H     = 80;
  const SUMMARY_H  = 26;
  const TABLE_H1   = 14 + 12;                             // group header + sub-header
  const TABLE_ROWS = data.performance.length * cfg.tableRowHeight;
  const TABLE_FT   = 12;
  const TABLE_H    = TABLE_H1 + TABLE_ROWS + TABLE_FT;
  const FOOTER_H   = 36;
  const MOTTO_H    = 11;

  const totalFixed = HEADER_H+TITLE_H+INFO_H+SUMMARY_H+TABLE_H+FOOTER_H+MOTTO_H;
  const TREND_H    = Math.max(80, PAGE_H - 2*MARGIN - totalFixed);

  const parent: Box = { x:MARGIN, y:MARGIN, w:PAGE_W-2*MARGIN, h:PAGE_H-2*MARGIN };
  const [headerBox,titleBox,infoBox,summaryBox,tableBox,trendBox,footerBox,mottoBox] =
    stackV(parent, 0, [HEADER_H,TITLE_H,INFO_H,SUMMARY_H,TABLE_H,TREND_H,FOOTER_H,MOTTO_H]);

  return {headerBox,titleBox,infoBox,summaryBox,tableBox,trendBox,footerBox,mottoBox};
}

// ═══════════════════════════════════════════════════════════════════════════════
// § 11  TEMPLATE CLASS
// ═══════════════════════════════════════════════════════════════════════════════

export class ReportCardTemplate {

  /**
   * Single-student PDF.
   * @param data   API response data for one student
   * @param theme  Theme name or custom Theme object (default: 'forest')
   * @param config Rendering config (default: DEFAULT_CONFIG)
   */
  static async generate(
    data: ReportData,
    theme: ThemeName | Theme = 'forest',
    config: Partial<ReportConfig> = {},
  ): Promise<Buffer> {
    return ReportCardTemplate.generateBatch([data], theme, config);
  }

  /**
   * Multi-student batch PDF — one A4 portrait page per student,
   * all merged into a single buffer.
   * @param reports Array of API report data objects
   * @param theme   Theme name or custom Theme object
   * @param config  Rendering config (merged with DEFAULT_CONFIG)
   */
  static async generateBatch(
    reports: ReportData[],
    theme: ThemeName | Theme = 'forest',
    config: Partial<ReportConfig> = {},
  ): Promise<Buffer> {
    const resolvedTheme: Theme  = typeof theme === 'string' ? themes[theme] : theme;
    const cfg: ReportConfig     = { ...DEFAULT_CONFIG, ...config };

    // Pre-build QR buffer (shared across all pages — uses school contact URL or placeholder)
    const qrUrl = reports[0]?.school.name
      ? `https://jalsoft.io/verify?school=${encodeURIComponent(reports[0].school.name)}`
      : 'https://jalsoft.io/verify';
    const qrBuf = cfg.showQR ? await buildQrBuffer(qrUrl) : null;

    const PDFDocumentCtor = (await import('pdfkit')).default as any;

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocumentCtor({
        size: [PAGE_W, PAGE_H], margin: 0,
        autoFirstPage: false, bufferPages: true,
        info: { Title:'Academic Report Cards', Producer:'JalSoft ReportEngine v2' },
      });
      const chunks: Buffer[] = [];
      doc.on('data',  (c: Buffer) => chunks.push(c));
      doc.on('end',   () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      reports.forEach(data => {
        doc.addPage({ size:[PAGE_W,PAGE_H], margin:0 });
        ReportCardTemplate.renderPage(doc, data, resolvedTheme, cfg, qrBuf);
      });

      doc.end();
    });
  }

  private static renderPage(doc:any, data:ReportData, theme:Theme, cfg:ReportConfig, qrBuf:Buffer|null): void {
    const ctx = new Ctx(doc, theme);
    const c   = theme.colors;

    // Page background + outer frame
    ctx.fillRect({x:0,y:0,w:PAGE_W,h:PAGE_H}, c.pageBg);
    ctx.strokeRect({x:MARGIN/2,y:MARGIN/2,w:PAGE_W-MARGIN,h:PAGE_H-MARGIN}, c.borderLight, 0.4);

    const lay = buildPageLayout(data, cfg);

    drawHeader(ctx,        lay.headerBox,  data.school, cfg);
    drawTitleBar(ctx,      lay.titleBox,   data);
    drawInfoRow(ctx,       lay.infoBox,    data, cfg);
    drawSummaryBar(ctx,    lay.summaryBox, data);
    drawSubjectsTable(ctx, lay.tableBox,   data, cfg);
    drawTrendRemarks(ctx,  lay.trendBox,   data, cfg, qrBuf);
    drawFooterBar(ctx,     lay.footerBox,  data, cfg);
    drawMottoBar(ctx,      lay.mottoBox,   data.school, cfg);
  }
}

// ── Convenience re-exports ────────────────────────────────────────────────────
export { themes as reportThemes, DEFAULT_CONFIG as reportDefaultConfig };
export type { Theme as ReportTheme, ReportConfig as ReportCardConfig };