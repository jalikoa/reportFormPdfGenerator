// src/modules/pdf/templates/exam-results.template.ts
//
// Exam Results Performance Report — Multi-page A4 Landscape PDF
//
// Architecture (mirrors report-card.template.ts):
//   § 1   Data types        — ExamResultsData + all sub-types (API contract)
//   § 2   ReportConfig      — config-driven feature toggles
//   § 3   Theme system      — 10 built-in themes (shares palette API)
//   § 4   Layout primitives — Box · snap · inset · stackV · stackH · splitH
//   § 5   Ctx               — chainable PDFKit wrapper
//   § 6   Micro-helpers     — decode · fit · gradeColor · ordinal · etc.
//   § 7   Chart primitives  — bar · grouped-bar · line · area · donut · deviation
//   § 8   Page sections     — cover · results-table · class-stats · subject-analysis ·
//                             grade-dist · top-performers · improvement · footer-band
//   § 9   Pagination engine — auto-splits table across pages
//   § 10  Template class    — ExamResultsTemplate.generate

// ═══════════════════════════════════════════════════════════════════════════════
// § 1  DATA TYPES  ← define your API contract here
// ═══════════════════════════════════════════════════════════════════════════════

export interface SubjectScore {
  score: number;
  subjectCode: string;
  grade: string;
  rubric: string;
  comments?: string;
}

export interface StudentResult {
  studentId: number;
  admissionNumber: string;
  studentName: string;
  className: string;
  branchName: string;
  branchId: number;
  classId: number;
  totalSubjects: number;
  averageScore: number;
  averageGrade: string;
  scores: Record<string, SubjectScore>;   // keyed by subject name
  subjects: Array<{ name: string; score: number; subjectCode: string; grade: string; rubric: string }>;
}

export interface ClassStat {
  classId: number;
  className: string;
  branchName: string;
  totalStudents: number;
  meanScore: number;
  meanGrade: string;
  highestScore: number;
  lowestScore: number;
  passCount: number;      // students >= passThreshold
  passRate: number;       // 0-100
  topStudentName: string;
  topStudentAdmNo: string;
  topStudentScore: number;
  subjectMeans: Record<string, number>;   // subject name → class mean
  gradeDistribution: Record<string, number>; // grade → count
}

export interface SubjectStat {
  subjectName: string;
  subjectCode: string;
  overallMean: number;
  previousMean?: number;   // for deviation arrows
  deviation?: number;      // overallMean - previousMean
  highestScore: number;
  lowestScore: number;
  passRate: number;
  gradeDistribution: Record<string, number>;
  classMeans: Record<string, number>;     // className → mean
}

export interface MostImproved {
  studentId: number;
  admissionNumber: string;
  studentName: string;
  className: string;
  previousScore: number;
  currentScore: number;
  improvement: number;
}

export interface TopPerformers {
  overallTop: { studentName: string; admissionNumber: string; className: string; score: number; grade: string };
  perClass: Array<{ className: string; studentName: string; admissionNumber: string; score: number; grade: string }>;
  mostImproved: MostImproved | null;
}

export interface TrendPoint {
  label: string;        // e.g. "Term 1 2024"
  overallMean: number;
  subjectMeans?: Record<string, number>;
}

export interface ExamResultsData {
  meta: {
    examName: string;      // e.g. "Term 1 End of Term Examination 2026"
    term: number;
    year: string;
    school: { name: string; address: string; contact: string; logo?: string | null };
    generatedDate?: string;
    passThreshold?: number;   // default 50
  };
  students: StudentResult[];          // paginated list
  classStats: ClassStat[];
  subjectStats: SubjectStat[];
  topPerformers: TopPerformers;
  historicalTrend?: TrendPoint[];     // school-wide trend over past exams
  // Optional extended analytics
  overallMean?: number;
  overallPassRate?: number;
  totalStudents?: number;
}

// ═══════════════════════════════════════════════════════════════════════════════
// § 2  REPORT CONFIG
// ═══════════════════════════════════════════════════════════════════════════════

export type ResultsColumnKey =
  | 'rank' | 'admNo' | 'name' | 'class' | 'branch'
  | 'total' | 'average' | 'grade';

export interface ExamReportConfig {
  // ── Page sections to include ─────────────────────────────────────────────
  showCoverSummary:       boolean;   // page 1: headline KPIs + school info
  showResultsTable:       boolean;   // ranked student list
  showClassStats:         boolean;   // per-class comparison table + chart
  showSubjectAnalysis:    boolean;   // subject means + deviation arrows
  showGradeDistribution:  boolean;   // grade-band bar chart per subject
  showTopPerformers:      boolean;   // spotlight cards
  showHistoricalTrend:    boolean;   // school-wide trend line chart
  showSubjectClassMatrix: boolean;   // heat-map: classes × subjects

  // ── Results table columns ────────────────────────────────────────────────
  tableColumns:     ResultsColumnKey[];
  showSubjectScores: boolean;        // expand subject score columns in table
  subjectColumns:   string[];        // which subjects to show (empty = all)

  // ── Thresholds & display ─────────────────────────────────────────────────
  passThreshold:    number;          // default 50
  topN:             number;          // highlight top-N students (default 3)
  rowsPerPage:      number;          // results table rows per page (default 35)

  // ── Branding ─────────────────────────────────────────────────────────────
  motto:            string;
  watermark:        boolean;         // faint "CONFIDENTIAL" or school name
}

export const DEFAULT_RESULTS_CONFIG: ExamReportConfig = {
  showCoverSummary:       true,
  showResultsTable:       true,
  showClassStats:         true,
  showSubjectAnalysis:    true,
  showGradeDistribution:  true,
  showTopPerformers:      true,
  showHistoricalTrend:    true,
  showSubjectClassMatrix: true,
  tableColumns:     ['rank','admNo','name','class','total','average','grade'],
  showSubjectScores: true,
  subjectColumns:   [],
  passThreshold:    50,
  topN:             3,
  rowsPerPage:      33,
  motto:            'Excellence Through Knowledge',
  watermark:        false,
};

// ═══════════════════════════════════════════════════════════════════════════════
// § 3  THEME SYSTEM  (same palette API as report-card.template.ts)
// ═══════════════════════════════════════════════════════════════════════════════

export interface ResultsPalette {
  primary: string;      primaryDark: string;    primaryLight: string;
  primaryMid: string;   primarySubtle: string;
  headerBg: string;     pageBg: string;
  surface: string;      surfaceAlt: string;
  border: string;       borderStrong: string;   borderLight: string;
  text: string;         textMuted: string;      textLight: string;
  textOnPrimary: string;
  // Grades
  gradeA: string;  gradeB: string;  gradeC: string;  gradeD: string;  gradeF: string;
  // Positive / negative
  pos: string;  neg: string;  neutral: string;
  // Chart palette (up to 8 series)
  chart: string[];
  chartGrid: string;
  // KPI tile colors
  kpi1: string;  kpi2: string;  kpi3: string;  kpi4: string;
}

export interface ResultsTheme {
  name:     string;
  colors:   ResultsPalette;
  grid:     number;
  rowH:     number;   // default data-table row height
  headerH:  number;   // cover header height
}

// Shared chart palette helpers
const CHART_GREEN  = ['#2d6a4f','#52b788','#95d5b2','#b7e4c7','#d8f3dc','#1b4332','#40916c','#74c69d'];
const CHART_BLUE   = ['#1565c0','#1976d2','#42a5f5','#90caf9','#bbdefb','#0d47a1','#1e88e5','#64b5f6'];
const CHART_MULTI  = ['#2d6a4f','#1565c0','#7b1fa2','#b45309','#0e7490','#be185d','#3730a3','#9f4520'];

export const resultThemes: Record<string, ResultsTheme> = {

  forest: {
    name:'forest', grid:2, rowH:14, headerH:72,
    colors: {
      primary:'#2d6a4f',    primaryDark:'#1b4332',   primaryLight:'#52b788',
      primaryMid:'#40916c', primarySubtle:'#d8f3dc',
      headerBg:'#ffffff',   pageBg:'#fdfdfd',
      surface:'#ffffff',    surfaceAlt:'#f4faf6',
      border:'#cde6d5',     borderStrong:'#2d6a4f',  borderLight:'#e8f5ec',
      text:'#1b2e25',       textMuted:'#4a6856',     textLight:'#8ab59a',
      textOnPrimary:'#ffffff',
      gradeA:'#1b4332',     gradeB:'#1565c0',  gradeC:'#b36a00',  gradeD:'#c0392b',  gradeF:'#7b0000',
      pos:'#1b4332',        neg:'#b30000',     neutral:'#555555',
      chart: CHART_MULTI,   chartGrid:'#d8f3dc',
      kpi1:'#2d6a4f',       kpi2:'#40916c',    kpi3:'#52b788',    kpi4:'#74c69d',
    },
  },

  royal: {
    name:'royal', grid:2, rowH:14, headerH:72,
    colors: {
      primary:'#1565c0',    primaryDark:'#0d47a1',   primaryLight:'#42a5f5',
      primaryMid:'#1976d2', primarySubtle:'#e3f2fd',
      headerBg:'#ffffff',   pageBg:'#fdfdfd',
      surface:'#ffffff',    surfaceAlt:'#f0f7ff',
      border:'#bbdefb',     borderStrong:'#1565c0',  borderLight:'#e8f3ff',
      text:'#0a1929',       textMuted:'#405f8a',     textLight:'#7da4c8',
      textOnPrimary:'#ffffff',
      gradeA:'#1b5e20',     gradeB:'#1565c0',  gradeC:'#e65100',  gradeD:'#b71c1c',  gradeF:'#7b0000',
      pos:'#1565c0',        neg:'#b71c1c',     neutral:'#555555',
      chart: CHART_BLUE,    chartGrid:'#bbdefb',
      kpi1:'#1565c0',       kpi2:'#1976d2',    kpi3:'#1e88e5',    kpi4:'#42a5f5',
    },
  },

  midnight: {
    name:'midnight', grid:2, rowH:14, headerH:72,
    colors: {
      primary:'#4cca5a',    primaryDark:'#2ea83a',   primaryLight:'#80e88a',
      primaryMid:'#3db847', primarySubtle:'#1a2e1b',
      headerBg:'#141414',   pageBg:'#0f0f0f',
      surface:'#1a1a1a',    surfaceAlt:'#222222',
      border:'#2e2e2e',     borderStrong:'#4cca5a',  borderLight:'#252525',
      text:'#e8e8e8',       textMuted:'#9a9a9a',     textLight:'#5a5a5a',
      textOnPrimary:'#0f0f0f',
      gradeA:'#4cca5a',     gradeB:'#60b0f0',  gradeC:'#ffd060',  gradeD:'#ff8060',  gradeF:'#ff4040',
      pos:'#4cca5a',        neg:'#ff6060',     neutral:'#9a9a9a',
      chart: ['#4cca5a','#60b0f0','#ffd060','#ce93d8','#ff9060','#80e88a','#42a5f5','#f48fb1'],
      chartGrid:'#252525',
      kpi1:'#4cca5a',       kpi2:'#3db847',    kpi3:'#2ea83a',    kpi4:'#1b4332',
    },
  },

  amber: {
    name:'amber', grid:2, rowH:14, headerH:72,
    colors: {
      primary:'#b45309',    primaryDark:'#78350f',   primaryLight:'#f59e0b',
      primaryMid:'#d97706', primarySubtle:'#fef3c7',
      headerBg:'#fffbf0',   pageBg:'#fffdf5',
      surface:'#ffffff',    surfaceAlt:'#fffaeb',
      border:'#fde68a',     borderStrong:'#b45309',  borderLight:'#fef9e0',
      text:'#1c0a00',       textMuted:'#785024',     textLight:'#c4a060',
      textOnPrimary:'#ffffff',
      gradeA:'#065f46',     gradeB:'#1d4ed8',  gradeC:'#b45309',  gradeD:'#b91c1c',  gradeF:'#7b0000',
      pos:'#78350f',        neg:'#b91c1c',     neutral:'#555555',
      chart: ['#b45309','#d97706','#f59e0b','#fbbf24','#065f46','#1d4ed8','#7c3aed','#be185d'],
      chartGrid:'#fde68a',
      kpi1:'#b45309',       kpi2:'#d97706',    kpi3:'#f59e0b',    kpi4:'#fbbf24',
    },
  },

  ocean: {
    name:'ocean', grid:2, rowH:14, headerH:72,
    colors: {
      primary:'#0e7490',    primaryDark:'#164e63',   primaryLight:'#22d3ee',
      primaryMid:'#0891b2', primarySubtle:'#ecfeff',
      headerBg:'#f0fbff',   pageBg:'#f8fdff',
      surface:'#ffffff',    surfaceAlt:'#f0fdff',
      border:'#a5f3fc',     borderStrong:'#0e7490',  borderLight:'#e0faff',
      text:'#082f49',       textMuted:'#2c6e85',     textLight:'#7ec8d8',
      textOnPrimary:'#ffffff',
      gradeA:'#065f46',     gradeB:'#1d4ed8',  gradeC:'#b45309',  gradeD:'#b91c1c',  gradeF:'#7b0000',
      pos:'#0e7490',        neg:'#b91c1c',     neutral:'#555555',
      chart: ['#0e7490','#0891b2','#22d3ee','#67e8f9','#a5f3fc','#164e63','#2d6a4f','#1565c0'],
      chartGrid:'#a5f3fc',
      kpi1:'#0e7490',       kpi2:'#0891b2',    kpi3:'#22d3ee',    kpi4:'#67e8f9',
    },
  },

  slate: {
    name:'slate', grid:2, rowH:14, headerH:72,
    colors: {
      primary:'#334155',    primaryDark:'#1e293b',   primaryLight:'#64748b',
      primaryMid:'#475569', primarySubtle:'#f1f5f9',
      headerBg:'#f8fafc',   pageBg:'#f8fafc',
      surface:'#ffffff',    surfaceAlt:'#f8fafc',
      border:'#cbd5e1',     borderStrong:'#334155',  borderLight:'#e2e8f0',
      text:'#0f172a',       textMuted:'#475569',     textLight:'#94a3b8',
      textOnPrimary:'#ffffff',
      gradeA:'#065f46',     gradeB:'#1d4ed8',  gradeC:'#92400e',  gradeD:'#991b1b',  gradeF:'#7b0000',
      pos:'#1e293b',        neg:'#991b1b',     neutral:'#555555',
      chart: CHART_MULTI,   chartGrid:'#e2e8f0',
      kpi1:'#334155',       kpi2:'#475569',    kpi3:'#64748b',    kpi4:'#94a3b8',
    },
  },

  maroon: {
    name:'maroon', grid:2, rowH:14, headerH:72,
    colors: {
      primary:'#7b1fa2',    primaryDark:'#4a148c',   primaryLight:'#ce93d8',
      primaryMid:'#8e24aa', primarySubtle:'#f3e5f5',
      headerBg:'#ffffff',   pageBg:'#fdfdfd',
      surface:'#ffffff',    surfaceAlt:'#faf4fd',
      border:'#e1bee7',     borderStrong:'#7b1fa2',  borderLight:'#f3eaf7',
      text:'#1a0a2e',       textMuted:'#6a3f80',     textLight:'#b08ec0',
      textOnPrimary:'#ffffff',
      gradeA:'#1b5e20',     gradeB:'#1565c0',  gradeC:'#e65100',  gradeD:'#b71c1c',  gradeF:'#7b0000',
      pos:'#7b1fa2',        neg:'#b71c1c',     neutral:'#555555',
      chart: ['#7b1fa2','#8e24aa','#ab47bc','#ce93d8','#1565c0','#2d6a4f','#b45309','#0e7490'],
      chartGrid:'#e1bee7',
      kpi1:'#7b1fa2',       kpi2:'#8e24aa',    kpi3:'#ab47bc',    kpi4:'#ce93d8',
    },
  },

  rose: {
    name:'rose', grid:2, rowH:14, headerH:72,
    colors: {
      primary:'#be185d',    primaryDark:'#831843',   primaryLight:'#f472b6',
      primaryMid:'#db2777', primarySubtle:'#fdf2f8',
      headerBg:'#fff9fb',   pageBg:'#fff9fb',
      surface:'#ffffff',    surfaceAlt:'#fdf4f9',
      border:'#fbcfe8',     borderStrong:'#be185d',  borderLight:'#fce7f3',
      text:'#1a0510',       textMuted:'#8f3060',     textLight:'#d080a0',
      textOnPrimary:'#ffffff',
      gradeA:'#065f46',     gradeB:'#1d4ed8',  gradeC:'#92400e',  gradeD:'#991b1b',  gradeF:'#7b0000',
      pos:'#be185d',        neg:'#991b1b',     neutral:'#555555',
      chart: ['#be185d','#db2777','#f472b6','#f9a8d4','#1565c0','#2d6a4f','#b45309','#0e7490'],
      chartGrid:'#fbcfe8',
      kpi1:'#be185d',       kpi2:'#db2777',    kpi3:'#f472b6',    kpi4:'#f9a8d4',
    },
  },

  indigo: {
    name:'indigo', grid:2, rowH:14, headerH:72,
    colors: {
      primary:'#3730a3',    primaryDark:'#1e1b4b',   primaryLight:'#818cf8',
      primaryMid:'#4338ca', primarySubtle:'#eef2ff',
      headerBg:'#f8f8ff',   pageBg:'#f8f8ff',
      surface:'#ffffff',    surfaceAlt:'#f0f0ff',
      border:'#c7d2fe',     borderStrong:'#3730a3',  borderLight:'#e8ebff',
      text:'#0c0a2e',       textMuted:'#3d3a80',     textLight:'#8080d0',
      textOnPrimary:'#ffffff',
      gradeA:'#065f46',     gradeB:'#1d4ed8',  gradeC:'#92400e',  gradeD:'#991b1b',  gradeF:'#7b0000',
      pos:'#3730a3',        neg:'#991b1b',     neutral:'#555555',
      chart: ['#3730a3','#4338ca','#6366f1','#818cf8','#2d6a4f','#0e7490','#b45309','#be185d'],
      chartGrid:'#c7d2fe',
      kpi1:'#3730a3',       kpi2:'#4338ca',    kpi3:'#6366f1',    kpi4:'#818cf8',
    },
  },

  terracotta: {
    name:'terracotta', grid:2, rowH:14, headerH:72,
    colors: {
      primary:'#9f4520',    primaryDark:'#65270e',   primaryLight:'#de7855',
      primaryMid:'#c1502a', primarySubtle:'#fdf0eb',
      headerBg:'#fffaf7',   pageBg:'#fffaf7',
      surface:'#ffffff',    surfaceAlt:'#fdf5f0',
      border:'#f4c4b0',     borderStrong:'#9f4520',  borderLight:'#fae8df',
      text:'#1c0800',       textMuted:'#7a3520',     textLight:'#c08060',
      textOnPrimary:'#ffffff',
      gradeA:'#065f46',     gradeB:'#1d4ed8',  gradeC:'#92400e',  gradeD:'#991b1b',  gradeF:'#7b0000',
      pos:'#9f4520',        neg:'#991b1b',     neutral:'#555555',
      chart: ['#9f4520','#c1502a','#de7855','#f4a080','#065f46','#1565c0','#7b1fa2','#0e7490'],
      chartGrid:'#f4c4b0',
      kpi1:'#9f4520',       kpi2:'#c1502a',    kpi3:'#de7855',    kpi4:'#f4a080',
    },
  },
};

export type ResultsThemeName = keyof typeof resultThemes;

// ═══════════════════════════════════════════════════════════════════════════════
// § 4  LAYOUT PRIMITIVES
// ═══════════════════════════════════════════════════════════════════════════════

export interface Box { x:number; y:number; w:number; h:number; }

export const snapN = (n:number, g:number) => Math.round(n/g)*g;

export function inset(box:Box, t:number, r?:number, b?:number, l?:number): Box {
  const top=t, right=r??t, bot=b??t, left=l??right;
  return { x:box.x+left, y:box.y+top, w:box.w-left-right, h:box.h-top-bot };
}
export function stackV(parent:Box, gap:number, heights:number[]): Box[] {
  let y=parent.y;
  return heights.map(h=>{ const b:Box={x:parent.x,y,w:parent.w,h}; y+=h+gap; return b; });
}
export function stackH(parent:Box, gap:number, widths:number[]): Box[] {
  let x=parent.x;
  return widths.map(w=>{ const b:Box={x,y:parent.y,w,h:parent.h}; x+=w+gap; return b; });
}
export function splitH(parent:Box, n:number, gap:number): Box[] {
  const cw=(parent.w-gap*(n-1))/n;
  return Array.from({length:n},(_,i)=>({x:parent.x+i*(cw+gap),y:parent.y,w:cw,h:parent.h}));
}
export const midX = (b:Box) => b.x+b.w/2;
export const midY = (b:Box) => b.y+b.h/2;

// ═══════════════════════════════════════════════════════════════════════════════
// § 5  CTX
// ═══════════════════════════════════════════════════════════════════════════════

interface TxtOpts { font?:string; size?:number; color?:string; align?:'left'|'center'|'right'; width?:number; cs?:number; lb?:boolean; }

class Ctx {
  readonly ty = { r:'Helvetica', b:'Helvetica-Bold' };
  constructor(public readonly doc:any, public readonly t:ResultsTheme) {}

  s(n:number) { return snapN(n, this.t.grid); }

  scope(fn:(c:Ctx)=>void): this { this.doc.save(); fn(this); this.doc.restore(); return this; }

  clip(box:Box, fn:(c:Ctx)=>void): this {
    return this.scope(c=>{ c.doc.rect(box.x,box.y,box.w,box.h).clip(); fn(c); });
  }

  fillRect(box:Box, color:string, r=0): this {
    if (r>0) this.doc.roundedRect(box.x,box.y,box.w,box.h,r).fill(color);
    else     this.doc.rect(box.x,box.y,box.w,box.h).fill(color);
    return this;
  }
  fillRectAlpha(box:Box, color:string, alpha:number, r=0): this {
    return this.scope(c=>{ c.doc.opacity(alpha); c.fillRect(box,color,r); });
  }
  strokeRect(box:Box, color:string, lw=0.5, r=0): this {
    this.doc.lineWidth(lw).strokeColor(color);
    if (r>0) this.doc.roundedRect(box.x,box.y,box.w,box.h,r).stroke();
    else     this.doc.rect(box.x,box.y,box.w,box.h).stroke();
    return this;
  }
  hline(y:number, x1:number, x2:number, color:string, lw=0.5): this {
    this.doc.lineWidth(lw).strokeColor(color).moveTo(x1,y).lineTo(x2,y).stroke(); return this;
  }
  vline(x:number, y1:number, y2:number, color:string, lw=0.5): this {
    this.doc.lineWidth(lw).strokeColor(color).moveTo(x,y1).lineTo(x,y2).stroke(); return this;
  }
  borderBottom(b:Box, c:string, lw=0.5) { return this.hline(b.y+b.h, b.x, b.x+b.w, c, lw); }
  borderTop   (b:Box, c:string, lw=0.5) { return this.hline(b.y,     b.x, b.x+b.w, c, lw); }
  borderRight (b:Box, c:string, lw=0.5) { return this.vline(b.x+b.w, b.y, b.y+b.h, c, lw); }
  borderLeft  (b:Box, c:string, lw=0.5) { return this.vline(b.x,     b.y, b.y+b.h, c, lw); }

  dot(cx:number, cy:number, r:number, color:string): this { this.doc.circle(cx,cy,r).fill(color); return this; }

  polyline(pts:[number,number][], color:string, lw:number, dashed=false): this {
    if (pts.length<2) return this;
    this.doc.save().lineWidth(lw).strokeColor(color).lineCap('round').lineJoin('round');
    if (dashed) this.doc.dash(2,{space:2});
    this.doc.moveTo(pts[0][0],pts[0][1]);
    pts.slice(1).forEach(([x,y])=>this.doc.lineTo(x,y));
    this.doc.stroke();
    if (dashed) this.doc.undash();
    this.doc.restore();
    return this;
  }

  text(str:string, x:number, y:number, opts:TxtOpts={}): this {
    const {font,size,color,align='left',width,cs,lb=false} = opts;
    if (font)  this.doc.font(font);
    if (size!==undefined) this.doc.fontSize(size);
    if (color) this.doc.fillColor(color);
    const o:any = {align,lineBreak:lb};
    if (width!==undefined) o.width=width;
    if (cs!==undefined)    o.characterSpacing=cs;
    this.doc.text(str,x,y,o);
    return this;
  }

  centeredText(str:string, box:Box, opts:TxtOpts={}): this {
    const {font,size,color,cs} = opts;
    if (font)  this.doc.font(font);
    if (size!==undefined) this.doc.fontSize(size);
    if (color) this.doc.fillColor(color);
    const lh = this.doc.currentLineHeight();
    const ty = box.y+(box.h-lh)/2;
    const o:any = {width:box.w, align:'center', lineBreak:false};
    if (cs!==undefined) o.characterSpacing=cs;
    this.doc.text(str,box.x,ty,o);
    return this;
  }

  measure(str:string, font:string, size:number): number {
    this.doc.font(font).fontSize(size); return this.doc.widthOfString(str);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// § 6  MICRO-HELPERS
// ═══════════════════════════════════════════════════════════════════════════════

const decode = (s:string) => !s ? '' :
  s.replace(/&#(\d+);/g,(_,c)=>String.fromCharCode(+c))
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

function gradeColor(grade:string, c:ResultsPalette): string {
  const g=(grade||'').toUpperCase();
  if (g==='A'||g==='A+') return c.gradeA;
  if (g.startsWith('A'))  return c.gradeA;
  if (g.startsWith('B'))  return c.gradeB;
  if (g.startsWith('C'))  return c.gradeC;
  if (g.startsWith('D'))  return c.gradeD;
  return c.gradeF;
}

// ═══════════════════════════════════════════════════════════════════════════════
// § 7  CHART PRIMITIVES
// ═══════════════════════════════════════════════════════════════════════════════

// ── 7.1  Horizontal bar chart ─────────────────────────────────────────────────
function drawHBar(ctx:Ctx, box:Box, items:{label:string; value:number; color?:string}[], maxVal:number, opts:{fontSize?:number; showVal?:boolean; barH?:number}={}): void {
  const {fontSize=6.5, showVal=true, barH=9} = opts;
  const c = ctx.t.colors;
  const gap = 2;
  const labelW = 90;
  const chartW = box.w - labelW - 40;
  const step = (barH + gap);

  items.forEach((item, i) => {
    const y = box.y + i * step;
    const bW = maxVal > 0 ? (item.value / maxVal) * chartW : 0;
    const color = item.color || ctx.t.colors.chart[i % ctx.t.colors.chart.length];

    // Label
    ctx.doc.font(ctx.ty.r).fontSize(fontSize).fillColor(c.text)
       .text(fit(ctx.doc, item.label, ctx.ty.r, fontSize, labelW-4), box.x, y+1, {width:labelW-4, align:'right', lineBreak:false});

    // Bar
    ctx.fillRect({x:box.x+labelW, y, w:Math.max(bW,2), h:barH}, color, 2);

    // Value
    if (showVal) {
      ctx.doc.font(ctx.ty.b).fontSize(fontSize).fillColor(c.text)
         .text(item.value.toFixed(1), box.x+labelW+bW+3, y+1, {lineBreak:false});
    }
  });
}

// ── 7.2  Vertical bar chart (grouped or single) ───────────────────────────────
function drawVBar(ctx:Ctx, box:Box, series:{label:string; values:number[]; colors:string[]}[], groupLabels:string[], opts:{showLegend?:boolean; showGrid?:boolean; yLabel?:string; maxVal?:number}={}): void {
  const c = ctx.t.colors;
  const {showGrid=true, maxVal} = opts;
  const padL=28, padR=8, padT=16, padB=22;
  const cW = box.w-padL-padR, cH = box.h-padT-padB;
  const n = groupLabels.length;
  if (n===0||series.length===0) return;

  const allVals = series.flatMap(s=>s.values).filter(v=>!isNaN(v)&&v>=0);
  const maxV = maxVal ?? Math.max(100, ...allVals) * 1.08;
  const toY = (v:number) => box.y+padT + cH - (v/maxV)*cH;
  const baseY = box.y+padT+cH;

  ctx.clip({x:box.x+padL-2, y:box.y, w:cW+padR+2, h:box.h-padB+2}, ()=>{
    // Grid
    if (showGrid) {
      [25,50,75,100].filter(v=>v<=maxV).forEach(v=>{
        ctx.hline(toY(v), box.x+padL, box.x+padL+cW, c.chartGrid, 0.4);
      });
    }
    ctx.hline(baseY, box.x+padL, box.x+padL+cW, c.border, 0.6);

    const groupW = cW / n;
    const barW   = Math.min(18, (groupW / series.length) * 0.7);
    const groupPad = (groupW - barW * series.length) / 2;

    groupLabels.forEach((lbl, gi) => {
      const gx = box.x + padL + gi * groupW;
      series.forEach((s, si) => {
        const v = s.values[gi] ?? 0;
        const bh = Math.max(1, (v/maxV)*cH);
        const bx = gx + groupPad + si * barW;
        const col = s.colors[si % s.colors.length];
        ctx.fillRect({x:bx, y:toY(v), w:barW, h:bh}, col, 2);
      });
      // X label
      ctx.doc.font(ctx.ty.r).fontSize(5).fillColor(c.textMuted)
         .text(fit(ctx.doc,lbl,ctx.ty.r,5,groupW-2), gx, baseY+3, {width:groupW-2, align:'center', lineBreak:false});
    });
  });

  // Y labels
  ctx.doc.font(ctx.ty.r).fontSize(4.5).fillColor(c.textLight);
  [0,25,50,75,100].filter(v=>v<=maxV).forEach(v=>{
    ctx.doc.text(String(v), box.x, toY(v)-3, {width:padL-2, align:'right', lineBreak:false});
  });
}

// ── 7.3  Line chart with area fill ────────────────────────────────────────────
function drawLineChart(ctx:Ctx, box:Box, series:{label:string; values:number[]; color:string}[], xLabels:string[], opts:{showGrid?:boolean; showDots?:boolean}={}): void {
  const c = ctx.t.colors;
  const {showGrid=true, showDots=true} = opts;
  const padL=28, padR=8, padT=14, padB=22;
  const cW=box.w-padL-padR, cH=box.h-padT-padB;
  const n=xLabels.length;
  if (n===0||series.length===0) return;

  const allV = series.flatMap(s=>s.values).filter(v=>!isNaN(v));
  const minV = Math.max(0, Math.min(...allV)-5);
  const maxV = Math.min(100, Math.max(...allV)+8);
  const range = maxV-minV||10;
  const toX = (i:number) => box.x+padL+(n>1?(i/(n-1))*cW:cW/2);
  const toY = (v:number) => box.y+padT+cH-((v-minV)/range)*cH;

  ctx.clip({x:box.x+padL-2, y:box.y, w:cW+padR+2, h:box.h}, ()=>{
    if (showGrid) {
      const gridVals = [Math.round(minV+range*0.33), Math.round(minV+range*0.66), Math.round(maxV)];
      gridVals.forEach(v=>ctx.hline(toY(v), box.x+padL, box.x+padL+cW, c.chartGrid, 0.4));
    }

    series.forEach(s=>{
      const pts: [number,number][] = s.values.map((v,i)=>[toX(i),toY(v)]);
      const baseY = box.y+padT+cH;
      // Area fill
      ctx.doc.save().opacity(0.13);
      ctx.doc.moveTo(pts[0][0], baseY);
      pts.forEach(([x,y])=>ctx.doc.lineTo(x,y));
      ctx.doc.lineTo(pts[pts.length-1][0], baseY).closePath().fill(s.color);
      ctx.doc.restore();
      // Line
      ctx.polyline(pts, s.color, 1.4);
      if (showDots) pts.forEach(([x,y])=>ctx.dot(x,y,2.2,s.color));
    });
  });

  // X labels
  ctx.doc.font(ctx.ty.r).fontSize(5).fillColor(c.textMuted);
  xLabels.forEach((l,i)=>{
    ctx.doc.text(decode(l).replace(/\\n|\n/g,' '), toX(i)-14, box.y+box.h-padB+3, {width:28, align:'center', lineBreak:false});
  });
  // Y labels
  ctx.doc.font(ctx.ty.r).fontSize(4.5).fillColor(c.textLight);
  const yVals = [Math.round(minV+range*0.33), Math.round(minV+range*0.66), Math.round(maxV)];
  yVals.forEach(v=>ctx.doc.text(String(v), box.x, toY(v)-3, {width:padL-2, align:'right', lineBreak:false}));
}

// ── 7.4  Donut chart ──────────────────────────────────────────────────────────
function drawDonut(ctx:Ctx, cx:number, cy:number, r:number, segments:{value:number; color:string; label:string}[], opts:{innerR?:number; fontSize?:number}={}): void {
  const {innerR=r*0.52, fontSize=5.5} = opts;
  const total = segments.reduce((s,sg)=>s+sg.value,0);
  if (total===0) return;
  let angle = -Math.PI/2;

  segments.forEach(sg=>{
    const sweep = (sg.value/total)*Math.PI*2;
    const endAngle = angle+sweep;
    ctx.doc.save().fillColor(sg.color);
    ctx.doc.path(`M ${cx+Math.cos(angle)*r} ${cy+Math.sin(angle)*r}`)
       .arc(cx,cy,r,angle,endAngle)
       .lineTo(cx+Math.cos(endAngle)*innerR, cy+Math.sin(endAngle)*innerR)
       .arc(cx,cy,innerR,endAngle,angle,true)
       .closePath().fill();
    ctx.doc.restore();
    angle = endAngle;
  });

  // Legend
  let legY = cy - segments.length * 7.5;
  segments.forEach(sg=>{
    ctx.fillRect({x:cx+r+8, y:legY, w:8, h:5.5}, sg.color, 1);
    ctx.doc.font(ctx.ty.r).fontSize(fontSize).fillColor(ctx.t.colors.text)
       .text(`${sg.label} (${sg.value})`, cx+r+20, legY, {lineBreak:false});
    legY += 10;
  });
}

// ── 7.5  Deviation indicators (subject vs previous exam) ──────────────────────
function drawDeviationRow(ctx:Ctx, box:Box, items:{label:string; current:number; previous:number; deviation:number}[], opts:{fontSize?:number}={}): void {
  const {fontSize=6.5} = opts;
  const c = ctx.t.colors;
  const colW = box.w / items.length;

  items.forEach((item, i) => {
    const cx = box.x + i * colW + colW / 2;
    const cy = midY(box);
    const isUp = item.deviation >= 0;

    // Background tile
    ctx.fillRectAlpha({x:box.x+i*colW+2, y:box.y+2, w:colW-4, h:box.h-4}, c.primary, 0.04, 4);

    // Label (subject code)
    ctx.doc.font(ctx.ty.b).fontSize(fontSize).fillColor(c.text)
       .text(fit(ctx.doc,item.label,ctx.ty.b,fontSize,colW-8), box.x+i*colW+4, box.y+4, {width:colW-8, align:'center', lineBreak:false});

    // Current score
    ctx.doc.font(ctx.ty.b).fontSize(9).fillColor(c.primaryDark)
       .text(item.current.toFixed(1), box.x+i*colW, box.y+13, {width:colW, align:'center', lineBreak:false});

    // Arrow
    const arrowColor = isUp ? c.pos : c.neg;
    const arrowY = box.y + 25;
    ctx.doc.save().fillColor(arrowColor);
    if (isUp) {
      ctx.doc.polygon([cx,arrowY], [cx-4,arrowY+6], [cx+4,arrowY+6]).fill();
    } else {
      ctx.doc.polygon([cx,arrowY+6], [cx-4,arrowY], [cx+4,arrowY]).fill();
    }
    ctx.doc.restore();

    // Deviation value
    ctx.doc.font(ctx.ty.b).fontSize(6).fillColor(arrowColor)
       .text(`${isUp?'+':''}${item.deviation.toFixed(1)}`, box.x+i*colW, box.y+33, {width:colW, align:'center', lineBreak:false});

    // Previous (small muted)
    ctx.doc.font(ctx.ty.r).fontSize(5.5).fillColor(c.textLight)
       .text(`prev: ${item.previous.toFixed(1)}`, box.x+i*colW, box.y+41, {width:colW, align:'center', lineBreak:false});

    // Divider
    if (i < items.length-1) ctx.vline(box.x+(i+1)*colW, box.y+4, box.y+box.h-4, c.borderLight, 0.3);
  });
}

// ── 7.6  Heat-map (classes × subjects) ───────────────────────────────────────
function drawHeatMap(ctx:Ctx, box:Box, rows:string[], cols:string[], data:number[][], thresholds:{low:number;high:number}, opts:{rowH?:number;cellFontSize?:number}={}): void {
  const {rowH=14, cellFontSize=6} = opts;
  const c = ctx.t.colors;
  const labelW = 80;
  const cellW = (box.w-labelW)/cols.length;

  // Column headers
  ctx.fillRect({x:box.x, y:box.y, w:box.w, h:rowH}, c.primary);
  cols.forEach((col,ci)=>{
    ctx.centeredText(fit(ctx.doc,col,ctx.ty.b,6.5,cellW-4), {x:box.x+labelW+ci*cellW,y:box.y,w:cellW,h:rowH}, {font:ctx.ty.b, size:6.5, color:c.textOnPrimary});
  });

  rows.forEach((row, ri)=>{
    const y = box.y+rowH+ri*rowH;
    const bg = ri%2===0 ? c.surface : c.surfaceAlt;
    ctx.fillRect({x:box.x, y, w:box.w, h:rowH}, bg);

    // Row label
    ctx.doc.font(ctx.ty.b).fontSize(cellFontSize).fillColor(c.text)
       .text(fit(ctx.doc,row,ctx.ty.b,cellFontSize,labelW-6), box.x+4, y+3, {lineBreak:false});

    cols.forEach((_, ci)=>{
      const val = data[ri]?.[ci] ?? 0;
      const ratio = Math.max(0, Math.min(1, (val-thresholds.low)/(thresholds.high-thresholds.low)));
      // Color from red→yellow→green
      const r2 = Math.round(176*(1-ratio));
      const g2 = Math.round(80+100*ratio);
      const b2 = 60;
      const cellColor = `rgb(${r2+60},${g2},${b2})`;
      ctx.fillRectAlpha({x:box.x+labelW+ci*cellW+1, y:y+1, w:cellW-2, h:rowH-2}, cellColor, 0.7, 2);
      ctx.centeredText(val.toFixed(1), {x:box.x+labelW+ci*cellW, y, w:cellW, h:rowH}, {font:ctx.ty.b, size:cellFontSize, color:'#ffffff'});
    });

    ctx.hline(y+rowH, box.x, box.x+box.w, c.borderLight, 0.25);
    cols.forEach((_,ci)=>ctx.vline(box.x+labelW+ci*cellW, box.y, box.y+rowH*(rows.length+1), c.borderLight, 0.2));
  });
  ctx.strokeRect({x:box.x, y:box.y, w:box.w, h:rowH*(rows.length+1)}, c.border, 0.6);
}

// ═══════════════════════════════════════════════════════════════════════════════
// § 8  PAGE SECTIONS
// ═══════════════════════════════════════════════════════════════════════════════

const PAGE_W = 841, PAGE_H = 595, MAR = 16;

function newPage(doc:any, theme:ResultsTheme): void {
  doc.addPage({size:[PAGE_W,PAGE_H], margin:0});
  // Subtle background
  if (theme.colors.pageBg !== '#ffffff') {
    doc.rect(0,0,PAGE_W,PAGE_H).fill(theme.colors.pageBg);
  }
}

// ── 8.0  Shared page header strip ─────────────────────────────────────────────
function drawPageHeader(ctx:Ctx, data:ExamResultsData, pageTitle:string, pageNum:string): void {
  const c = ctx.t.colors;
  const box: Box = {x:0, y:0, w:PAGE_W, h:32};
  ctx.fillRect(box, c.primary);
  ctx.fillRect({x:0,y:0,w:PAGE_W,h:2}, c.primaryLight);

  ctx.doc.font(ctx.ty.b).fontSize(8).fillColor(c.textOnPrimary)
     .text(decode(data.meta.school.name), MAR, 11, {lineBreak:false});
  ctx.doc.font(ctx.ty.b).fontSize(8.5).fillColor(c.textOnPrimary)
     .text(decode(data.meta.examName), MAR, 11, {width:PAGE_W-MAR*2-100, align:'center', lineBreak:false});
  ctx.doc.font(ctx.ty.r).fontSize(7).fillColor(c.primaryLight)
     .text(`${pageTitle}  |  ${pageNum}`, PAGE_W-MAR-120, 8, {width:120, align:'right', lineBreak:false});
  ctx.doc.font(ctx.ty.r).fontSize(6.5).fillColor(c.primaryLight)
     .text(data.meta.generatedDate ?? new Date().toLocaleDateString('en-GB'), PAGE_W-MAR-120, 18, {width:120, align:'right', lineBreak:false});
}

// ── 8.1  Cover / summary page ─────────────────────────────────────────────────
function drawCoverPage(ctx:Ctx, data:ExamResultsData, cfg:ExamReportConfig): void {
  const c = ctx.t.colors;
  const contentW = PAGE_W - 2*MAR;

  // ── Full-width hero header ────────────────────────────────────────────────
  const heroH = 70;
  ctx.fillRect({x:0,y:0,w:PAGE_W,h:heroH}, c.primary);
  ctx.fillRect({x:0,y:0,w:PAGE_W,h:3}, c.primaryLight);
  ctx.fillRect({x:0,y:heroH-3,w:PAGE_W,h:3}, c.primaryLight);

  ctx.doc.font(ctx.ty.b).fontSize(18).fillColor(c.textOnPrimary)
     .text(decode(data.meta.school.name), MAR, 14, {width:contentW, align:'center', lineBreak:false});
  ctx.doc.font(ctx.ty.b).fontSize(11).fillColor(c.primaryLight)
     .text(decode(data.meta.examName), MAR, 36, {width:contentW, align:'center', lineBreak:false});
  ctx.doc.font(ctx.ty.r).fontSize(8).fillColor(c.primaryLight)
     .text(`${decode(data.meta.school.address)}  ·  ${decode(data.meta.school.contact)}`, MAR, 52, {width:contentW, align:'center', lineBreak:false});

  let y = heroH + 10;

  // ── KPI tiles ─────────────────────────────────────────────────────────────
  const kpiH = 56;
  const kpis = [
    { label:'TOTAL STUDENTS',   value: String(data.totalStudents ?? data.students.length),           color: c.kpi1 },
    { label:'SCHOOL MEAN',      value: `${(data.overallMean ?? 0).toFixed(1)}%`,                     color: c.kpi2 },
    { label:'PASS RATE',        value: `${(data.overallPassRate ?? 0).toFixed(1)}%`,                 color: c.kpi3 },
    { label:'TOTAL CLASSES',    value: String(data.classStats.length),                               color: c.kpi4 },
    { label:'TOP SCORE',        value: `${data.topPerformers.overallTop?.score?.toFixed(1) ?? '-'}%`, color: c.chart?.[0] || c.primary },
    { label:'SUBJECTS',         value: String(data.subjectStats.length),                             color: c.chart?.[1] || c.primaryMid },
  ];
  const tileW = contentW / kpis.length;
  kpis.forEach((kpi,i)=>{
    const tx = MAR + i*tileW;
    ctx.fillRect({x:tx+2, y, w:tileW-4, h:kpiH}, kpi.color, 6);
    ctx.fillRectAlpha({x:tx+2, y, w:tileW-4, h:kpiH}, '#ffffff', 0.08, 6);
    ctx.doc.font(ctx.ty.r).fontSize(6).fillColor('rgba(255,255,255,0.75)')
       .text(kpi.label, tx+2, y+8, {width:tileW-4, align:'center', lineBreak:false, characterSpacing:0.4});
    ctx.doc.font(ctx.ty.b).fontSize(20).fillColor('#ffffff')
       .text(kpi.value, tx+2, y+18, {width:tileW-4, align:'center', lineBreak:false});
  });
  y += kpiH + 12;

  // ── Left: class ranking chart | Right: subject means chart ───────────────
  const halfW = (contentW - 10) / 2;
  const chartH = 140;

  // Class ranking (horizontal bars)
  ctx.fillRect({x:MAR, y, w:halfW, h:chartH+28}, c.surface, 4);
  ctx.strokeRect({x:MAR, y, w:halfW, h:chartH+28}, c.borderLight, 0.5, 4);
  ctx.doc.font(ctx.ty.b).fontSize(8).fillColor(c.text)
     .text('Class Performance Ranking', MAR+8, y+7, {lineBreak:false});
  ctx.hline(y+18, MAR+4, MAR+halfW-4, c.borderLight, 0.5);

  const classItems = [...data.classStats]
    .sort((a,b)=>b.meanScore-a.meanScore)
    .slice(0,10)
    .map((cs,i)=>({label:`${cs.className} (${cs.branchName})`, value:cs.meanScore, color:c.chart[i%c.chart.length]}));
  drawHBar(ctx, {x:MAR+8, y:y+22, w:halfW-16, h:chartH}, classItems, 100, {fontSize:6, barH:9});

  // Subject means (vertical bars)
  const rX = MAR + halfW + 10;
  ctx.fillRect({x:rX, y, w:halfW, h:chartH+28}, c.surface, 4);
  ctx.strokeRect({x:rX, y, w:halfW, h:chartH+28}, c.borderLight, 0.5, 4);
  ctx.doc.font(ctx.ty.b).fontSize(8).fillColor(c.text)
     .text('Subject Mean Scores', rX+8, y+7, {lineBreak:false});
  ctx.hline(y+18, rX+4, rX+halfW-4, c.borderLight, 0.5);

  const subjItems = data.subjectStats.map((ss,i)=>({
    label: ss.subjectCode || ss.subjectName,
    values: [ss.overallMean],
    colors: [c.chart[i % c.chart.length]],
  }));
  const subjLabels = data.subjectStats.map(ss=>ss.subjectCode||ss.subjectName);
  drawVBar(ctx, {x:rX+6, y:y+22, w:halfW-12, h:chartH}, subjItems, subjLabels, {showGrid:true, maxVal:100});

  y += chartH + 28 + 10;

  // ── Top performers spotlight ──────────────────────────────────────────────
  if (cfg.showTopPerformers && data.topPerformers.overallTop) {
    const spotH = 50;
    ctx.fillRect({x:MAR, y, w:contentW, h:spotH}, c.primarySubtle, 6);
    ctx.strokeRect({x:MAR, y, w:contentW, h:spotH}, c.border, 0.5, 6);
    ctx.fillRect({x:MAR, y, w:4, h:spotH}, c.primary, 2);

    const top = data.topPerformers.overallTop;
    ctx.doc.font(ctx.ty.b).fontSize(7).fillColor(c.primaryDark)
       .text('🏆  OVERALL TOP PERFORMER', MAR+12, y+7, {lineBreak:false});
    ctx.doc.font(ctx.ty.b).fontSize(12).fillColor(c.primary)
       .text(decode(top.studentName), MAR+12, y+17, {lineBreak:false});
    ctx.doc.font(ctx.ty.r).fontSize(7.5).fillColor(c.textMuted)
       .text(`${decode(top.admissionNumber)}  ·  ${decode(top.className)}  ·  Score: ${top.score.toFixed(1)}%  ·  Grade: ${top.grade}`, MAR+12, y+33, {lineBreak:false});

    if (data.topPerformers.mostImproved) {
      const mi = data.topPerformers.mostImproved;
      ctx.doc.font(ctx.ty.b).fontSize(7).fillColor(c.pos)
         .text('📈  MOST IMPROVED:', MAR + contentW/2 + 10, y+7, {lineBreak:false});
      ctx.doc.font(ctx.ty.b).fontSize(11).fillColor(c.pos)
         .text(decode(mi.studentName), MAR+contentW/2+10, y+17, {lineBreak:false});
      ctx.doc.font(ctx.ty.r).fontSize(7.5).fillColor(c.textMuted)
         .text(`${decode(mi.admissionNumber)}  ·  ${decode(mi.className)}  ·  +${mi.improvement.toFixed(1)}% improvement`, MAR+contentW/2+10, y+33, {lineBreak:false});
    }
    y += spotH + 10;
  }

  // ── Footer band ───────────────────────────────────────────────────────────
  drawFooterBand(ctx, data, cfg, 1);
}

// ── 8.2  Results table (paginated) ────────────────────────────────────────────
function drawResultsTablePages(doc:any, ctx0:Ctx, theme:ResultsTheme, data:ExamResultsData, cfg:ExamReportConfig): void {
  const c = theme.colors;
  const students = [...data.students].sort((a,b)=>b.averageScore-a.averageScore);
  const subjects = cfg.subjectColumns.length > 0
    ? cfg.subjectColumns
    : (data.subjectStats.map(s=>s.subjectName).filter(Boolean));

  const ROWY  = 14;
  const HEAD1 = 15;  // group header
  const HEAD2 = 13;  // sub-header
  const FOOTER_H = 18;
  const contentW = PAGE_W - 2*MAR;

  // Build column layout
  const fixedCols: {key:string; label:string; w:number}[] = [];
  if (cfg.tableColumns.includes('rank'))    fixedCols.push({key:'rank',    label:'#',       w:22});
  if (cfg.tableColumns.includes('admNo'))   fixedCols.push({key:'admNo',   label:'ADM NO',  w:78});
  if (cfg.tableColumns.includes('name'))    fixedCols.push({key:'name',    label:'NAME',    w:105});
  if (cfg.tableColumns.includes('class'))   fixedCols.push({key:'class',   label:'CLASS',   w:55});
  if (cfg.tableColumns.includes('branch'))  fixedCols.push({key:'branch',  label:'BRANCH',  w:50});
  if (cfg.tableColumns.includes('total'))   fixedCols.push({key:'total',   label:'TOTAL',   w:48});
  if (cfg.tableColumns.includes('average')) fixedCols.push({key:'average', label:'AVG %',   w:42});
  if (cfg.tableColumns.includes('grade'))   fixedCols.push({key:'grade',   label:'GRADE',   w:36});

  const subjectW = cfg.showSubjectScores && subjects.length > 0
    ? Math.max(22, Math.min(32, (contentW - fixedCols.reduce((s,c)=>s+c.w,0)) / subjects.length))
    : 0;

  const totalColW = fixedCols.reduce((s,c)=>s+c.w,0) + subjects.length * subjectW;
  const scale = totalColW > contentW ? contentW / totalColW : 1;
  const scaledFixed = fixedCols.map(c=>({...c, w:c.w*scale}));
  const scaledSubjW = subjectW * scale;

  const colX: number[] = [];
  let cx = MAR;
  scaledFixed.forEach(c=>{ colX.push(cx); cx+=c.w; });
  subjects.forEach(()=>{ colX.push(cx); cx+=scaledSubjW; });

  const totalTableW = cx - MAR;
  const usableH = PAGE_H - 32 - HEAD1 - HEAD2 - FOOTER_H - 10; // below header strip
  const rowsPerPage = Math.floor(usableH / ROWY);

  const totalPages = Math.ceil(students.length / rowsPerPage);

  for (let page = 0; page < totalPages; page++) {
    newPage(doc, theme);
    const ctx = new Ctx(doc, theme);
    drawPageHeader(ctx, data, 'Student Results', `Page ${page+2} of ${totalPages+1}`);

    let tableY = 35;

    // ── Table header row 1 ────────────────────────────────────────────────
    ctx.fillRect({x:MAR, y:tableY, w:totalTableW, h:HEAD1}, c.primary);
    if (cfg.showSubjectScores && subjects.length>0) {
      const subjectStartX = colX[scaledFixed.length];
      const subjectTotalW = subjects.length * scaledSubjW;
      ctx.centeredText('SUBJECT SCORES', {x:subjectStartX, y:tableY, w:subjectTotalW, h:HEAD1}, {font:ctx.ty.b, size:7, color:c.textOnPrimary, cs:0.2});
      ctx.vline(subjectStartX, tableY, tableY+HEAD1, c.primaryLight, 0.4);
    }
    scaledFixed.forEach((col,i)=>{
      ctx.centeredText(col.label, {x:colX[i], y:tableY, w:col.w, h:HEAD1}, {font:ctx.ty.b, size:6.5, color:c.textOnPrimary});
    });

    // ── Table header row 2 (subject names) ───────────────────────────────
    ctx.fillRect({x:MAR, y:tableY+HEAD1, w:totalTableW, h:HEAD2}, c.primaryDark);
    if (cfg.showSubjectScores) {
      subjects.forEach((subj, si) => {
        const sx = colX[scaledFixed.length + si];
        ctx.centeredText(fit(ctx.doc, subj.split(' ')[0].substring(0,6), ctx.ty.b, 6, scaledSubjW-2),
          {x:sx, y:tableY+HEAD1, w:scaledSubjW, h:HEAD2}, {font:ctx.ty.b, size:6, color:c.textOnPrimary});
        if (si < subjects.length-1) ctx.vline(sx+scaledSubjW, tableY, tableY+HEAD1+HEAD2, c.primaryLight, 0.2);
      });
    }

    tableY += HEAD1 + HEAD2;

    // ── Data rows ─────────────────────────────────────────────────────────
    const slice = students.slice(page*rowsPerPage, (page+1)*rowsPerPage);
    const globalOffset = page * rowsPerPage;

    slice.forEach((student, ri) => {
      const ry = tableY + ri * ROWY;
      const globalRank = globalOffset + ri + 1;
      const isTop = globalRank <= cfg.topN;
      const rowBg = isTop ? (c.primarySubtle) : (ri%2===0 ? c.surface : c.surfaceAlt);
      ctx.fillRect({x:MAR, y:ry, w:totalTableW, h:ROWY}, rowBg);

      const vals: Record<string,{text:string; color?:string; bold?:boolean; align?:'left'|'center'|'right'}> = {
        rank:    {text:String(globalRank), bold:isTop, align:'center', color:isTop?c.primary:c.textMuted},
        admNo:   {text:decode(student.admissionNumber)},
        name:    {text:decode(student.studentName), bold:true},
        class:   {text:decode(student.className), align:'center'},
        branch:  {text:decode(student.branchName)},
        total:   {text:`${(student.averageScore*student.totalSubjects).toFixed(0)}/${student.totalSubjects*100}`, align:'center'},
        average: {text:student.averageScore.toFixed(1)+'%', bold:true, color:c.primaryDark, align:'center'},
        grade:   {text:student.averageGrade, bold:true, color:gradeColor(student.averageGrade,c), align:'center'},
      };

      scaledFixed.forEach((col,ci) => {
        const cell = vals[col.key];
        if (!cell) return;
        const font = cell.bold ? ctx.ty.b : ctx.ty.r;
        const fs = 7;
        const cp = inset({x:colX[ci], y:ry, w:col.w, h:ROWY}, 1.5, 2);
        ctx.doc.font(font).fontSize(fs).fillColor(cell.color ?? c.text)
           .text(fit(ctx.doc,cell.text,font,fs,cp.w), cp.x, cp.y, {width:cp.w, align:cell.align??'left', lineBreak:false});
        if (ci < scaledFixed.length-1 || cfg.showSubjectScores) {
          ctx.vline(colX[ci]+col.w, ry, ry+ROWY, c.borderLight, 0.2);
        }
      });

      if (cfg.showSubjectScores) {
        subjects.forEach((subj, si) => {
          const sx = colX[scaledFixed.length + si];
          const scoreObj = student.scores[subj];
          const score = scoreObj?.score ?? '-';
          const grade = scoreObj?.grade ?? '';
          const col = gradeColor(grade, c);
          const cp = inset({x:sx, y:ry, w:scaledSubjW, h:ROWY}, 1, 1);
          ctx.doc.font(ctx.ty.b).fontSize(6.5).fillColor(col)
             .text(String(score), cp.x, cp.y, {width:cp.w, align:'center', lineBreak:false});
        });
      }

      ctx.hline(ry+ROWY, MAR, MAR+totalTableW, c.borderLight, 0.25);
    });

    // Top border of table, outer border
    ctx.strokeRect({x:MAR, y:35, w:totalTableW, h:HEAD1+HEAD2+slice.length*ROWY}, c.border, 0.6);

    drawFooterBand(ctx, data, cfg, page+2);
  }
}

// ── 8.3  Class statistics page ────────────────────────────────────────────────
function drawClassStatsPage(doc:any, theme:ResultsTheme, data:ExamResultsData, cfg:ExamReportConfig, pageNum:number): void {
  newPage(doc, theme);
  const ctx = new Ctx(doc, theme);
  const c = theme.colors;
  const contentW = PAGE_W - 2*MAR;

  drawPageHeader(ctx, data, 'Class Statistics', `Page ${pageNum}`);
  let y = 38;

  // ── Class comparison table ───────────────────────────────────────────────
  const tableTitle = 'Class Performance Summary';
  ctx.doc.font(ctx.ty.b).fontSize(10).fillColor(c.text).text(tableTitle, MAR, y, {lineBreak:false});
  y += 14;

  const cols = [
    {key:'rank', label:'#', w:20},
    {key:'class', label:'CLASS', w:80},
    {key:'branch', label:'BRANCH', w:70},
    {key:'students', label:'STUDENTS', w:55},
    {key:'mean', label:'MEAN %', w:52},
    {key:'grade', label:'GRADE', w:40},
    {key:'pass', label:'PASS%', w:45},
    {key:'highest', label:'HIGHEST', w:48},
    {key:'lowest', label:'LOWEST', w:48},
    {key:'top', label:'TOP STUDENT', w:0}, // flex
  ];
  const fixedW = cols.reduce((s,c)=>s+c.w,0);
  cols[cols.length-1].w = Math.max(60, contentW-fixedW);

  const colX2: number[] = [];
  let cx2 = MAR;
  cols.forEach(c=>{ colX2.push(cx2); cx2+=c.w; });

  const rowH = 13;
  ctx.fillRect({x:MAR, y, w:contentW, h:13}, c.primary);
  cols.forEach((col,i)=>{
    ctx.centeredText(col.label, {x:colX2[i], y, w:col.w, h:13}, {font:ctx.ty.b, size:6.5, color:c.textOnPrimary});
    if (i<cols.length-1) ctx.vline(colX2[i]+col.w, y, y+13, c.primaryLight, 0.3);
  });
  y += 13;

  const sorted = [...data.classStats].sort((a,b)=>b.meanScore-a.meanScore);
  sorted.forEach((cs,i)=>{
    const ry = y + i*rowH;
    ctx.fillRect({x:MAR, y:ry, w:contentW, h:rowH}, i%2===0?c.surface:c.surfaceAlt);
    const vals: Record<string,{text:string; color?:string; bold?:boolean}> = {
      rank:     {text:String(i+1), color:c.textMuted},
      class:    {text:decode(cs.className), bold:true},
      branch:   {text:decode(cs.branchName)},
      students: {text:String(cs.totalStudents), color:c.text},
      mean:     {text:cs.meanScore.toFixed(1)+'%', bold:true, color:c.primaryDark},
      grade:    {text:cs.meanGrade, bold:true, color:gradeColor(cs.meanGrade,c)},
      pass:     {text:cs.passRate.toFixed(1)+'%', color:cs.passRate>=70?c.pos:c.neg},
      highest:  {text:cs.highestScore.toFixed(1), color:c.pos},
      lowest:   {text:cs.lowestScore.toFixed(1), color:c.neg},
      top:      {text:`${decode(cs.topStudentName)} (${cs.topStudentScore.toFixed(1)}%)`},
    };
    cols.forEach((col,ci)=>{
      const cell = vals[col.key];
      if (!cell) return;
      const font = cell.bold ? ctx.ty.b : ctx.ty.r;
      const fs = 7;
      const cp = inset({x:colX2[ci], y:ry, w:col.w, h:rowH}, 1.5, 2);
      ctx.doc.font(font).fontSize(fs).fillColor(cell.color??c.text)
         .text(fit(ctx.doc,cell.text,font,fs,cp.w), cp.x, cp.y, {width:cp.w, align:'center', lineBreak:false});
      if (ci<cols.length-1) ctx.vline(colX2[ci]+col.w, ry, ry+rowH, c.borderLight, 0.2);
    });
    ctx.hline(ry+rowH, MAR, MAR+contentW, c.borderLight, 0.25);
  });
  ctx.strokeRect({x:MAR, y:y-13, w:contentW, h:13+sorted.length*rowH}, c.border, 0.6);
  y += sorted.length * rowH + 16;

  // ── Class mean chart ──────────────────────────────────────────────────────
  const chartH = 115;
  const halfW = (contentW - 10) / 2;

  ctx.doc.font(ctx.ty.b).fontSize(9).fillColor(c.text).text('Class Mean Scores', MAR, y, {lineBreak:false});
  ctx.doc.font(ctx.ty.b).fontSize(9).fillColor(c.text).text('Pass Rate by Class', MAR+halfW+10, y, {lineBreak:false});
  y += 12;

  // Mean bar chart
  ctx.fillRect({x:MAR, y, w:halfW, h:chartH}, c.surface, 4);
  ctx.strokeRect({x:MAR, y, w:halfW, h:chartH}, c.borderLight, 0.5, 4);
  drawVBar(ctx, {x:MAR+4, y:y+4, w:halfW-8, h:chartH-8},
    sorted.map((cs,i)=>({label:cs.className, values:[cs.meanScore], colors:[c.chart[i%c.chart.length]]})),
    sorted.map(cs=>cs.className), {maxVal:100});

  // Pass rate line chart
  ctx.fillRect({x:MAR+halfW+10, y, w:halfW, h:chartH}, c.surface, 4);
  ctx.strokeRect({x:MAR+halfW+10, y, w:halfW, h:chartH}, c.borderLight, 0.5, 4);
  drawLineChart(ctx, {x:MAR+halfW+14, y:y+4, w:halfW-8, h:chartH-8},
    [{label:'Pass Rate', values:sorted.map(cs=>cs.passRate), color:c.primary}],
    sorted.map(cs=>cs.className));

  drawFooterBand(ctx, data, cfg, pageNum);
}

// ── 8.4  Subject analysis page ────────────────────────────────────────────────
function drawSubjectAnalysisPage(doc:any, theme:ResultsTheme, data:ExamResultsData, cfg:ExamReportConfig, pageNum:number): void {
  newPage(doc, theme);
  const ctx = new Ctx(doc, theme);
  const c = theme.colors;
  const contentW = PAGE_W - 2*MAR;

  drawPageHeader(ctx, data, 'Subject Analysis', `Page ${pageNum}`);
  let y = 38;

  ctx.doc.font(ctx.ty.b).fontSize(10).fillColor(c.text).text('Subject Performance Analysis', MAR, y, {lineBreak:false});
  y += 14;

  // ── Subject stats table ──────────────────────────────────────────────────
  const sCols = [
    {key:'code',   label:'CODE', w:42},
    {key:'name',   label:'SUBJECT', w:110},
    {key:'mean',   label:'MEAN %', w:50},
    {key:'prev',   label:'PREV %', w:48},
    {key:'dev',    label:'DEVIATION', w:58},
    {key:'high',   label:'HIGHEST', w:48},
    {key:'low',    label:'LOWEST', w:48},
    {key:'pass',   label:'PASS %', w:48},
  ];
  const sColX: number[] = [];
  let scx = MAR;
  sCols.forEach(c=>{ sColX.push(scx); scx+=c.w; });

  ctx.fillRect({x:MAR, y, w:contentW, h:13}, c.primary);
  sCols.forEach((col,i)=>{
    ctx.centeredText(col.label, {x:sColX[i], y, w:col.w, h:13}, {font:ctx.ty.b, size:6.5, color:c.textOnPrimary});
    if (i<sCols.length-1) ctx.vline(sColX[i]+col.w, y, y+13, c.primaryLight, 0.3);
  });
  y += 13;

  const rowH = 13;
  data.subjectStats.forEach((ss, i) => {
    const ry = y + i*rowH;
    ctx.fillRect({x:MAR, y:ry, w:contentW, h:rowH}, i%2===0?c.surface:c.surfaceAlt);
    const dev = ss.deviation ?? (ss.previousMean !== undefined ? ss.overallMean - ss.previousMean : undefined);
    const vals: Record<string,{text:string; color?:string; bold?:boolean}> = {
      code:  {text: ss.subjectCode, bold:true, color:c.primary},
      name:  {text: decode(ss.subjectName)},
      mean:  {text: ss.overallMean.toFixed(1)+'%', bold:true, color:c.primaryDark},
      prev:  {text: ss.previousMean !== undefined ? ss.previousMean.toFixed(1)+'%' : '—', color:c.textMuted},
      dev:   dev !== undefined ? {text:`${dev>=0?'+':''}${dev.toFixed(1)}%`, bold:true, color:dev>=0?c.pos:c.neg} : {text:'—', color:c.textMuted},
      high:  {text: ss.highestScore.toFixed(0), color:c.pos},
      low:   {text: ss.lowestScore.toFixed(0), color:c.neg},
      pass:  {text: ss.passRate.toFixed(1)+'%', color:ss.passRate>=70?c.pos:c.neg},
    };
    sCols.forEach((col,ci)=>{
      const cell = vals[col.key];
      if (!cell) return;
      const font = cell.bold ? ctx.ty.b : ctx.ty.r;
      const fs = 7;
      const cp = inset({x:sColX[ci], y:ry, w:col.w, h:rowH}, 1.5, 2);
      ctx.doc.font(font).fontSize(fs).fillColor(cell.color??c.text)
         .text(fit(ctx.doc,cell.text,font,fs,cp.w), cp.x, cp.y, {width:cp.w, align:'center', lineBreak:false});
      if (ci<sCols.length-1) ctx.vline(sColX[ci]+col.w, ry, ry+rowH, c.borderLight, 0.2);
    });
    ctx.hline(ry+rowH, MAR, MAR+contentW, c.borderLight, 0.25);
  });
  ctx.strokeRect({x:MAR, y:y-13, w:contentW, h:13+data.subjectStats.length*rowH}, c.border, 0.6);
  y += data.subjectStats.length * rowH + 14;

  // ── Deviation chart ───────────────────────────────────────────────────────
  const deviationSubjects = data.subjectStats.filter(ss=>ss.previousMean!==undefined && ss.deviation!==undefined);
  if (deviationSubjects.length > 0 && y + 60 < PAGE_H - 30) {
    ctx.doc.font(ctx.ty.b).fontSize(9).fillColor(c.text)
       .text('Deviation from Previous Exam', MAR, y, {lineBreak:false});
    y += 12;
    const devBoxH = Math.min(58, PAGE_H - y - 30);
    ctx.fillRect({x:MAR, y, w:contentW, h:devBoxH}, c.surface, 4);
    ctx.strokeRect({x:MAR, y, w:contentW, h:devBoxH}, c.borderLight, 0.5, 4);
    drawDeviationRow(ctx, {x:MAR+4, y:y+2, w:contentW-8, h:devBoxH-4},
      deviationSubjects.slice(0,14).map(ss=>({
        label: ss.subjectCode||ss.subjectName,
        current: ss.overallMean,
        previous: ss.previousMean!,
        deviation: ss.deviation!,
      })));
  }

  drawFooterBand(ctx, data, cfg, pageNum);
}

// ── 8.5  Grade distribution page ──────────────────────────────────────────────
function drawGradeDistPage(doc:any, theme:ResultsTheme, data:ExamResultsData, cfg:ExamReportConfig, pageNum:number): void {
  newPage(doc, theme);
  const ctx = new Ctx(doc, theme);
  const c = theme.colors;
  const contentW = PAGE_W - 2*MAR;

  drawPageHeader(ctx, data, 'Grade Distribution', `Page ${pageNum}`);
  let y = 38;

  ctx.doc.font(ctx.ty.b).fontSize(10).fillColor(c.text).text('Grade Distribution by Subject', MAR, y, {lineBreak:false});
  y += 14;

  // All grade bands
  const GRADES = ['A','A-','B+','B','B-','C+','C','C-','D+','D','D-','E'];
  const GRADE_COLORS: Record<string,string> = {
    'A':c.gradeA,'A-':c.gradeA,'B+':c.gradeB,'B':c.gradeB,'B-':c.gradeB,
    'C+':c.gradeC,'C':c.gradeC,'C-':c.gradeC,'D+':c.gradeD,'D':c.gradeD,'D-':c.gradeD,'E':c.gradeF,
  };

  // Subject grade distribution — stacked bar per subject
  const chartH = 100;
  ctx.fillRect({x:MAR, y, w:contentW, h:chartH+4}, c.surface, 4);
  ctx.strokeRect({x:MAR, y, w:contentW, h:chartH+4}, c.borderLight, 0.5, 4);

  const subjCount = data.subjectStats.length;
  const barW = Math.min(28, (contentW-40) / subjCount);
  const chartL = MAR + 36, chartT = y+4, usableH = chartH-22;
  const baseY = chartT + usableH;

  data.subjectStats.forEach((ss, si) => {
    const bx = chartL + si * (barW + 3);
    const total = Object.values(ss.gradeDistribution||{}).reduce((s,v)=>s+v,0) || 1;
    let stackY = baseY;

    GRADES.forEach(g => {
      const cnt = ss.gradeDistribution?.[g] ?? 0;
      if (cnt === 0) return;
      const bh = Math.max(1, (cnt/total)*usableH);
      stackY -= bh;
      ctx.fillRect({x:bx, y:stackY, w:barW, h:bh}, GRADE_COLORS[g]||c.textLight, 1);
    });

    // X label
    ctx.doc.font(ctx.ty.r).fontSize(5).fillColor(c.textMuted)
       .text(ss.subjectCode||ss.subjectName.slice(0,5), bx, baseY+3, {width:barW, align:'center', lineBreak:false});
  });

  // Y axis labels
  [0,25,50,75,100].forEach(v=>{
    const ly = chartT + usableH - (v/100)*usableH;
    ctx.hline(ly, chartL-2, chartL+(subjCount*(barW+3)), c.chartGrid, 0.3);
    ctx.doc.font(ctx.ty.r).fontSize(4.5).fillColor(c.textLight)
       .text(v+'%', MAR, ly-3, {width:32, align:'right', lineBreak:false});
  });

  // Legend
  let legX = chartL;
  const legY = y + chartH - 12;
  ['A/A-','B+/B/B-','C+/C/C-','D+/D/D-','E'].forEach((lbl,i)=>{
    const cols = [c.gradeA,c.gradeB,c.gradeC,c.gradeD,c.gradeF];
    ctx.fillRect({x:legX, y:legY, w:8, h:6}, cols[i], 1);
    ctx.doc.font(ctx.ty.r).fontSize(5.5).fillColor(c.text).text(lbl, legX+10, legY, {lineBreak:false});
    legX += 50;
  });

  y += chartH + 14;

  // ── Per-class grade distribution table ────────────────────────────────────
  if (y + 80 < PAGE_H - 30) {
    ctx.doc.font(ctx.ty.b).fontSize(9).fillColor(c.text).text('Grade Distribution by Class', MAR, y, {lineBreak:false});
    y += 12;

    const gCols = ['A','A-','B+','B','B-','C+','C'].map(g=>({key:g, w:32}));
    const gColsAll = [{key:'class',w:80}, {key:'students',w:50}, ...gCols, {key:'pass',w:44}];
    const gColX: number[] = [];
    let gcx = MAR;
    gColsAll.forEach(c=>{ gColX.push(gcx); gcx+=c.w; });

    ctx.fillRect({x:MAR, y, w:contentW, h:12}, c.primary);
    gColsAll.forEach((col,i)=>{
      ctx.centeredText(col.key==='class'?'CLASS':col.key==='students'?'TOTAL':col.key==='pass'?'PASS%':col.key,
        {x:gColX[i], y, w:col.w, h:12}, {font:ctx.ty.b, size:6.5, color:c.textOnPrimary});
      if (i<gColsAll.length-1) ctx.vline(gColX[i]+col.w, y, y+12, c.primaryLight, 0.3);
    });
    y += 12;

    data.classStats.forEach((cs,i)=>{
      const ry = y+i*12;
      ctx.fillRect({x:MAR, y:ry, w:contentW, h:12}, i%2===0?c.surface:c.surfaceAlt);
      gColsAll.forEach((col,ci)=>{
        let val='', color=c.text, bold=false;
        if (col.key==='class')    { val=decode(cs.className); bold=true; }
        else if (col.key==='students') { val=String(cs.totalStudents); }
        else if (col.key==='pass') { val=cs.passRate.toFixed(1)+'%'; color=cs.passRate>=70?c.pos:c.neg; bold=true; }
        else { const n=cs.gradeDistribution?.[col.key]??0; val=n>0?String(n):'–'; color=n>0?gradeColor(col.key,c):c.textLight; }
        const font = bold ? ctx.ty.b : ctx.ty.r;
        ctx.doc.font(font).fontSize(6.5).fillColor(color)
           .text(val, gColX[ci]+2, ry+3, {width:col.w-4, align:'center', lineBreak:false});
        if (ci<gColsAll.length-1) ctx.vline(gColX[ci]+col.w, ry, ry+12, c.borderLight, 0.2);
      });
      ctx.hline(ry+12, MAR, MAR+contentW, c.borderLight, 0.25);
    });
    ctx.strokeRect({x:MAR, y:y-12, w:contentW, h:12+data.classStats.length*12}, c.border, 0.6);
  }

  drawFooterBand(ctx, data, cfg, pageNum);
}

// ── 8.6  Historical trend + subject×class heat-map page ───────────────────────
function drawAnalyticsPage(doc:any, theme:ResultsTheme, data:ExamResultsData, cfg:ExamReportConfig, pageNum:number): void {
  newPage(doc, theme);
  const ctx = new Ctx(doc, theme);
  const c = theme.colors;
  const contentW = PAGE_W - 2*MAR;

  drawPageHeader(ctx, data, 'Analytics', `Page ${pageNum}`);
  let y = 38;

  const halfW = (contentW-10)/2;

  // ── Historical trend chart ────────────────────────────────────────────────
  if (cfg.showHistoricalTrend && data.historicalTrend && data.historicalTrend.length >= 2) {
    ctx.doc.font(ctx.ty.b).fontSize(9).fillColor(c.text).text('School-wide Performance Trend', MAR, y, {lineBreak:false});
    y += 12;
    const trendH = 110;
    ctx.fillRect({x:MAR, y, w:contentW, h:trendH}, c.surface, 4);
    ctx.strokeRect({x:MAR, y, w:contentW, h:trendH}, c.borderLight, 0.5, 4);
    drawLineChart(ctx, {x:MAR+4, y:y+4, w:contentW-8, h:trendH-8},
      [{label:'Overall Mean', values:data.historicalTrend.map(t=>t.overallMean), color:c.primary}],
      data.historicalTrend.map(t=>t.label), {showDots:true});
    y += trendH + 14;
  }

  // ── Subject × Class heat-map ──────────────────────────────────────────────
  if (cfg.showSubjectClassMatrix && data.subjectStats.length>0 && data.classStats.length>0) {
    ctx.doc.font(ctx.ty.b).fontSize(9).fillColor(c.text).text('Subject × Class Mean Score Matrix', MAR, y, {lineBreak:false});
    y += 12;

    const rows = data.classStats.map(cs=>cs.className);
    const cols = data.subjectStats.map(ss=>ss.subjectCode||ss.subjectName.substring(0,6));
    const matData = data.classStats.map(cs=>
      data.subjectStats.map(ss=>cs.subjectMeans?.[ss.subjectName]??0)
    );
    const allMeans = matData.flat().filter(v=>v>0);
    const minM = Math.min(...allMeans, 40);
    const maxM = Math.max(...allMeans, 90);

    const heatH = rows.length * 14 + 14;
    ctx.fillRect({x:MAR, y, w:contentW, h:heatH}, c.surface, 4);
    drawHeatMap(ctx, {x:MAR, y, w:contentW, h:heatH}, rows, cols, matData, {low:minM, high:maxM}, {rowH:14});
    y += heatH + 14;
  }

  // ── Top performers per class ──────────────────────────────────────────────
  if (cfg.showTopPerformers && data.topPerformers.perClass.length>0 && y + 60 < PAGE_H-30) {
    ctx.doc.font(ctx.ty.b).fontSize(9).fillColor(c.text).text('Top Performer per Class', MAR, y, {lineBreak:false});
    y += 12;

    const perRow = 4;
    const tileW = contentW / perRow;
    const tileH = 36;

    data.topPerformers.perClass.forEach((tp, i)=>{
      const tx = MAR + (i%perRow)*tileW;
      const ty2 = y + Math.floor(i/perRow) * (tileH+4);
      ctx.fillRect({x:tx+2, y:ty2, w:tileW-4, h:tileH}, c.primarySubtle, 4);
      ctx.fillRect({x:tx+2, y:ty2, w:3, h:tileH}, c.primary, 2);
      ctx.doc.font(ctx.ty.b).fontSize(6.5).fillColor(c.primaryDark)
         .text(decode(tp.className), tx+10, ty2+4, {lineBreak:false});
      ctx.doc.font(ctx.ty.b).fontSize(8.5).fillColor(c.text)
         .text(fit(ctx.doc,decode(tp.studentName),ctx.ty.b,8.5,tileW-20), tx+10, ty2+13, {lineBreak:false});
      ctx.doc.font(ctx.ty.r).fontSize(6.5).fillColor(c.textMuted)
         .text(`${tp.score.toFixed(1)}%  ·  ${tp.grade}`, tx+10, ty2+25, {lineBreak:false});
    });
  }

  drawFooterBand(ctx, data, cfg, pageNum);
}

// ── 8.7  Footer band ──────────────────────────────────────────────────────────
function drawFooterBand(ctx:Ctx, data:ExamResultsData, cfg:ExamReportConfig, pageNum:number): void {
  const c = ctx.t.colors;
  const footY = PAGE_H - 18;
  ctx.fillRect({x:0, y:footY, w:PAGE_W, h:18}, c.primaryDark);
  ctx.doc.font(ctx.ty.r).fontSize(6).fillColor(c.primaryLight)
     .text(`${cfg.motto}  ·  ${decode(data.meta.school.name)}`, MAR, footY+5, {lineBreak:false});
  ctx.doc.font(ctx.ty.r).fontSize(6).fillColor(c.primaryLight)
     .text(`Generated: ${data.meta.generatedDate ?? new Date().toLocaleDateString('en-GB')}  ·  Page ${pageNum}`,
       PAGE_W-MAR-180, footY+5, {width:180, align:'right', lineBreak:false});
}

// ═══════════════════════════════════════════════════════════════════════════════
// § 9  TEMPLATE CLASS
// ═══════════════════════════════════════════════════════════════════════════════

export class ExamResultsTemplate {

  /**
   * Generate exam results PDF.
   * @param data    ExamResultsData (pass your entire enriched API response)
   * @param theme   Theme name or full ResultsTheme object (default: 'forest')
   * @param config  Partial config (merged with DEFAULT_RESULTS_CONFIG)
   */
  static async generate(
    data: ExamResultsData,
    theme: ResultsThemeName | ResultsTheme = 'forest',
    config: Partial<ExamReportConfig> = {},
  ): Promise<Buffer> {
    const resolvedTheme: ResultsTheme = typeof theme === 'string' ? resultThemes[theme] : theme;
    const cfg: ExamReportConfig = { ...DEFAULT_RESULTS_CONFIG, ...config };

    // Enrich meta
    data.meta.generatedDate = data.meta.generatedDate ?? new Date().toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});
    data.meta.passThreshold = data.meta.passThreshold ?? cfg.passThreshold;
    data.totalStudents = data.totalStudents ?? data.students.length;

    if (!data.overallMean && data.students.length>0) {
      data.overallMean = data.students.reduce((s,st)=>s+st.averageScore,0) / data.students.length;
    }
    if (!data.overallPassRate && data.students.length>0) {
      const passing = data.students.filter(st=>st.averageScore >= cfg.passThreshold).length;
      data.overallPassRate = (passing / data.students.length) * 100;
    }

    const PDFDocCtor = (await import('pdfkit')).default as any;

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocCtor({
        size: [PAGE_W, PAGE_H], margin: 0,
        autoFirstPage: false, bufferPages: true,
        info: { Title: decode(data.meta.examName), Producer: 'JalSoft ExamEngine v2' },
      });

      const chunks: Buffer[] = [];
      doc.on('data',  (c: Buffer) => chunks.push(c));
      doc.on('end',   () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // ── Page 1: Cover ────────────────────────────────────────────────────
      if (cfg.showCoverSummary) {
        newPage(doc, resolvedTheme);
        const ctx = new Ctx(doc, resolvedTheme);
        drawCoverPage(ctx, data, cfg);
      }

      // ── Pages 2-N: Results table ─────────────────────────────────────────
      if (cfg.showResultsTable) {
        const ctx0 = new Ctx(doc, resolvedTheme);
        drawResultsTablePages(doc, ctx0, resolvedTheme, data, cfg);
      }

      let nextPage = (cfg.showCoverSummary?1:0) +
        (cfg.showResultsTable ? Math.ceil(data.students.length / cfg.rowsPerPage) : 0) + 2;

      // ── Class stats ───────────────────────────────────────────────────────
      if (cfg.showClassStats && data.classStats.length>0) {
        drawClassStatsPage(doc, resolvedTheme, data, cfg, nextPage++);
      }

      // ── Subject analysis ──────────────────────────────────────────────────
      if (cfg.showSubjectAnalysis && data.subjectStats.length>0) {
        drawSubjectAnalysisPage(doc, resolvedTheme, data, cfg, nextPage++);
      }

      // ── Grade distribution ────────────────────────────────────────────────
      if (cfg.showGradeDistribution) {
        drawGradeDistPage(doc, resolvedTheme, data, cfg, nextPage++);
      }

      // ── Analytics (trend + heat-map + top performers) ─────────────────────
      if (cfg.showHistoricalTrend || cfg.showSubjectClassMatrix || cfg.showTopPerformers) {
        drawAnalyticsPage(doc, resolvedTheme, data, cfg, nextPage++);
      }

      doc.end();
    });
  }
}

// ── Convenience re-exports ────────────────────────────────────────────────────
export { resultThemes as examThemes, DEFAULT_RESULTS_CONFIG as examDefaultConfig };
export type { ResultsTheme as ExamTheme };