import { Injectable, Logger } from '@nestjs/common';
import { ReportCardTemplate, ReportData, PerformanceRow, themes, ThemeName } from './templates/report-form.template';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class PdfService {
  private readonly logger = new Logger(PdfService.name);
  private readonly outputDir = path.join(process.cwd(), 'generated-pdfs');

  private readonly subjects = [
    'Mathematics',
    'English',
    'Kiswahili',
    'Chemistry',
    'Physics',
    'Biology',
    'History & Govt',
    'Geography',
    'CRE',
    'Agriculture',
    'Business Studies',
    'Computer Studies',
  ];

  private readonly teachers = [
    'Mr. Kamau',
    'Ms. Odhiambo',
    'Mr. Mutua',
    'Mrs. Njeri',
    'Mr. Omondi',
    'Ms. Wanjiku',
    'Mr. Maina',
    'Mrs. Kipchoge',
  ];

  private readonly studentNames = [
    'Aaron Mwangi',
    'Brian Otieno',
    'Caroline Wanjiru',
    'David Kipchoge',
    'Elizabeth Akinyi',
    'Francis Mutuma',
    'Grace Nyambura',
    'Henry Ochieng',
    'Irene Wanjiku',
    'James Kimani',
    'Kevin Odhiambo',
    'Lucy Chebet',
  ];

  private readonly houseNames = ['North', 'South', 'East', 'West'];

  constructor() {
    this.ensureOutputDirectory();
  }

  private ensureOutputDirectory(): void {
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
      this.logger.log(`Created output directory: ${this.outputDir}`);
    }
  }

  /**
   * Generate realistic performance data for 10+ subjects
   */
  private generatePerformanceData(studentIndex: number): PerformanceRow[] {
    return this.subjects.map((subject, idx) => {
      const baseScore = 50 + ((studentIndex * 7 + idx * 3) % 45);
      const cat1 = Math.min(100, baseScore + ((studentIndex + idx) % 15) - 7);
      const cat2 = Math.min(100, baseScore + ((studentIndex * 2 + idx) % 12) - 6);
      const cat3 = Math.min(100, baseScore + ((studentIndex + idx * 2) % 10) - 5);
      const endTerm = Math.min(100, Math.round((cat1 + cat2 + cat3) / 3) + ((studentIndex * idx) % 8) - 4);

      const grade = this.calculateGrade(endTerm);
      const gradeClass = this.calculateGradeClass(grade);

      return {
        subject,
        cat1: cat1.toFixed(0),
        cat2: cat2.toFixed(0),
        cat3: cat3.toFixed(0),
        endTerm: endTerm.toFixed(0),
        subjectVap: Math.floor(Math.random() * 15) + 1,
        rank: `${Math.floor(Math.random() * 40) + 1}`,
        comment: this.getComment(endTerm),
        teacher: this.teachers[idx % this.teachers.length],
        marksDev: `${Math.random() > 0.5 ? '+' : ''}${Math.floor(Math.random() * 10) - 5}`,
        grade,
        gradeClass,
      };
    });
  }

  private calculateGrade(score: number): string {
    if (score >= 80) return 'A';
    if (score >= 75) return 'A-';
    if (score >= 70) return 'B+';
    if (score >= 65) return 'B';
    if (score >= 60) return 'B-';
    if (score >= 55) return 'C+';
    if (score >= 50) return 'C';
    if (score >= 45) return 'C-';
    if (score >= 40) return 'D+';
    if (score >= 35) return 'D';
    if (score >= 30) return 'D-';
    return 'E';
  }

  private calculateGradeClass(grade: string): string {
    if (grade.startsWith('A')) return 'EE';
    if (grade.startsWith('B')) return 'ME';
    if (grade.startsWith('C')) return 'BE';
    return 'AE';
  }

  private getComment(score: number): string {
    if (score >= 80) return 'Outstanding performance';
    if (score >= 70) return 'Excellent work';
    if (score >= 60) return 'Good effort';
    if (score >= 50) return 'Satisfactory';
    if (score >= 40) return 'Needs improvement';
    return 'Requires serious attention';
  }

  /**
   * Generate sample/placeholder report data for testing
   */
  private createSampleData(studentIndex: number): ReportData {
    const performance = this.generatePerformanceData(studentIndex);
    const meanScore = performance.reduce((acc, row) => acc + parseFloat(row.endTerm), 0) / performance.length;
    const totalMarks = performance.reduce((acc, row) => acc + parseFloat(row.endTerm), 0);

    return {
      school: {
        name: 'Test Secondary School',
        address: 'P.O. Box 12345, Nairobi, Kenya | Tel: +254 700 123 456',
        contact: 'info@testschool.ac.ke | www.testschool.ac.ke',
        logo: null,
      },
      reportInfo: {
        term: 1,
        year: '2026',
        closingDate: '2026-04-10',
        openingDate: '2026-01-05',
        title: 'Term 1 Academic Report',
      },
      student: {
        name: this.studentNames[studentIndex % this.studentNames.length],
        admNo: `ADM-2026-${String(studentIndex).padStart(4, '0')}`,
        form: `Form ${3 + (studentIndex % 2)}`,
        vap: this.houseNames[studentIndex % this.houseNames.length],
        photoUrl: undefined,
      },
      stats: {
        mean: meanScore.toFixed(1),
        totalMarks: totalMarks.toFixed(0),
        totalPoints: `${Math.floor(totalMarks / 12)}`,
        streamPosition: `${studentIndex + 1}`,
        overallPosition: `${(studentIndex + 1) * 2}`,
      },
      performance,
      subjectChart: {
        labels: performance.slice(0, 6).map(p => p.subject.substring(0, 4)),
        studentScores: performance.slice(0, 6).map(p => parseFloat(p.endTerm)),
        classAvgScores: performance.slice(0, 6).map(p => parseFloat(p.endTerm) - 5 - Math.random() * 8),
      },
      performanceTrend: {
        labels: ['Term 1\n2025', 'Term 2\n2025', 'Term 3\n2025', 'Term 1\n2026'],
        scores: [
          meanScore - 8 - Math.random() * 4,
          meanScore - 4 - Math.random() * 3,
          meanScore - 2 - Math.random() * 2,
          meanScore,
        ].map(s => Math.round(s)),
        title: 'Performance Trend',
      },
      remarks: {
        classTeacher: {
          name: 'Mr. Class Teacher',
          comment: this.getClassTeacherComment(meanScore),
        },
        headTeacher: {
          name: 'Dr. Head Teacher',
          comment: this.getHeadTeacherComment(meanScore),
        },
      },
    };
  }

  private getClassTeacherComment(meanScore: number): string {
    if (meanScore >= 80) return 'An exceptional student. A role model to others. Keep up the excellent work!';
    if (meanScore >= 70) return 'A diligent student who shows great promise. Continue working hard!';
    if (meanScore >= 60) return 'Good progress this term. With more focus, you can achieve even better results.';
    if (meanScore >= 50) return 'Satisfactory performance. I encourage you to put more effort in your studies.';
    return 'You need to work much harder. Please see me for guidance on improvement.';
  }

  private getHeadTeacherComment(meanScore: number): string {
    if (meanScore >= 80) return 'Outstanding achievement! The school is proud of your performance.';
    if (meanScore >= 70) return 'Excellent progress. Continue to uphold our school values of excellence.';
    if (meanScore >= 60) return 'Good work. I encourage you to aim higher in the coming term.';
    if (meanScore >= 50) return 'Fair performance. With dedication, you can achieve much better results.';
    return 'I urge you to take your studies more seriously. Visit your counselors for support.';
  }

  /**
   * Generate a single PDF with sample data
   * @param studentIndex - Student identifier for sample data
   * @param theme - Theme name (default: 'forest')
   * @returns Buffer containing the PDF
   */
  async generateSinglePdf(
    studentIndex: number = 1,
    theme: ThemeName = 'forest',
  ): Promise<Buffer> {
    this.logger.log(`Generating single PDF for student ${studentIndex}...`);

    const sampleData = this.createSampleData(studentIndex);
    const pdfBuffer = await ReportCardTemplate.generate(sampleData, theme);

    this.logger.log(`Successfully generated PDF for student ${studentIndex}`);
    return pdfBuffer;
  }

  /**
   * Generate multiple PDFs with sample data (separate files)
   * @param count - Number of PDFs to generate
   * @param theme - Theme name (default: 'forest')
   * @returns Array of PDF buffers
   */
  async generateMultiplePdfs(
    count: number,
    theme: ThemeName = 'forest',
  ): Promise<Buffer[]> {
    this.logger.log(`Starting generation of ${count} PDFs...`);
    const startTime = Date.now();

    const pdfBuffers = await Promise.all(
      Array.from({ length: count }, (_, index) =>
        this.generateSinglePdf(index + 1, theme),
      ),
    );

    const duration = Date.now() - startTime;
    this.logger.log(
      `Successfully generated ${count} PDFs in ${duration}ms`,
    );

    return pdfBuffers;
  }

  /**
   * Generate a combined PDF with multiple students (one page per student)
   * @param studentCount - Number of students to include
   * @param theme - Theme name (default: 'forest')
   * @returns Buffer containing the combined PDF
   */
  async generateCombinedPdf(
    studentCount: number = 10,
    theme: ThemeName = 'forest',
  ): Promise<Buffer> {
    this.logger.log(`Generating combined PDF with ${studentCount} students...`);
    const startTime = Date.now();

    const reports: ReportData[] = Array.from({ length: studentCount }, (_, index) =>
      this.createSampleData(index + 1),
    );

    const pdfBuffer = await ReportCardTemplate.generateBatch(reports, theme);

    const duration = Date.now() - startTime;
    this.logger.log(
      `Successfully generated combined PDF (${studentCount} students) in ${duration}ms`,
    );

    return pdfBuffer;
  }

  /**
   * Save a PDF buffer to file system
   * @param pdfBuffer - PDF buffer to save
   * @param fileName - Optional custom filename
   * @returns Full path to saved file
   */
  async savePdfToFile(pdfBuffer: Buffer, fileName?: string): Promise<string> {
    const timestamp = Date.now();
    const safeFileName = fileName || `report-${timestamp}.pdf`;
    const filePath = path.join(this.outputDir, safeFileName);

    fs.writeFileSync(filePath, pdfBuffer);
    this.logger.log(`Saved PDF to: ${filePath}`);

    return filePath;
  }
}
