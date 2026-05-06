import { Injectable, Logger } from '@nestjs/common';
import {
  ExamResultsTemplate,
  ExamResultsData,
  StudentResult,
  ClassStat,
  SubjectStat,
  TopPerformers,
  SubjectScore,
  ExamReportConfig,
  resultThemes,
  ResultsThemeName,
} from '../templates/exam-results.template';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class ExamResultsService {
  private readonly logger = new Logger(ExamResultsService.name);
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

  private readonly studentNames = [
    'Aaron Mwangi', 'Brian Otieno', 'Caroline Wanjiru', 'David Kipchoge',
    'Elizabeth Akinyi', 'Francis Mutuma', 'Grace Nyambura', 'Henry Ochieng',
    'Irene Wanjiku', 'James Kimani', 'Kevin Odhiambo', 'Lucy Chebet',
    'Michael Kariuki', 'Nancy Jebet', 'Patrick Mwenda', 'Queen Atieno',
    'Robert Kimutai', 'Sarah Wambui', 'Thomas Omondi', 'Ursula Chepkemoi',
    'Victor Mutua', 'Winnie Njeri', 'Xavier Kiprono', 'Yvonne Adhiambo',
    'Zachary Maina', 'Alice Wanjiru', 'Benard Cheruiyot', 'Catherine Moraa',
    'Daniel Koech', 'Esther Wangari', 'Fredrick Ochieng', 'Gladys Achieng',
    'Harrison Kiptoo', 'Ivy Wambui', 'John Kipchumba', 'Karen Jepkemoi',
    'Leonard Otieno', 'Mary Chebet', 'Nicholas Mutua', 'Olivia Nyambura',
    'Peter Kimani', 'Rachel Wanjiku', 'Samuel Koech', 'Tabitha Akinyi',
    'Vincent Omondi', 'Wangari Kamau', 'Yusuf Hassan', 'Zipporah Chepkoech',
    'Andrew Kiptoo', 'Beatrice Wanjiru', 'Charles Ochieng', 'Diana Jebet',
    'Emmanuel Mutua', 'Faith Wambui', 'George Kipchoge', 'Hannah Nyambura',
    'Isaac Cheruiyot', 'Janet Omondi', 'Kenneth Kimani', 'Lilian Chebet',
    'Moses Koech', 'Naomi Wanjiku', 'Oscar Ochieng', 'Priscilla Akinyi',
    'Richard Mutua', 'Susan Wanjiru', 'Timothy Kiprono', 'Una Jebet',
    'Vincent Kiptoo', 'Winnie Chepkemoi', 'Xavier Omondi', 'Yolanda Wambui',
    'Zachary Kimani', 'Angela Chebet', 'Bruce Koech', 'Christine Wanjiku',
    'Dennis Ochieng', 'Eunice Akinyi', 'Franklin Mutua', 'Gloria Wanjiru',
    'Herman Kipchoge', 'Iris Jebet', 'Jason Kiptoo', 'Katherine Chepkemoi',
    'Lawrence Omondi', 'Monica Wambui', 'Nathan Kimani', 'Octavia Chebet',
    'Philip Koech', 'Quincy Wanjiku', 'Ronald Ochieng', 'Stella Akinyi',
    'Tony Mutua', 'Vera Wanjiru', 'Wilson Kiprono', 'Zoe Jebet',
  ];

  private readonly classNames = ['Form 1 North', 'Form 1 South', 'Form 2 East', 'Form 2 West', 'Form 3 North', 'Form 3 South', 'Form 4 East', 'Form 4 West'];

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
   * Calculate grade from score
   */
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

  /**
   * Generate subject scores for a student
   */
  private generateSubjectScores(studentIndex: number, abilityFactor: number): Record<string, SubjectScore> {
    const scores: Record<string, SubjectScore> = {};
    const subjectsArray = this.subjects;

    subjectsArray.forEach((subject, idx) => {
      // Base score varies by student ability and subject
      const subjectDifficulty = (idx % 5) - 2; // -2 to +2 difficulty
      const baseScore = 50 + abilityFactor + ((studentIndex * 7 + idx * 3) % 30) - subjectDifficulty * 3;
      const score = Math.max(25, Math.min(95, Math.round(baseScore)));

      scores[subject] = {
        score,
        subjectCode: `${subject.substring(0, 3).toUpperCase()}${100 + idx}`,
        grade: this.calculateGrade(score),
        rubric: score >= 70 ? 'Excellent' : score >= 50 ? 'Satisfactory' : 'Needs Improvement',
        comments: this.getSubjectComment(subject, score),
      };
    });

    return scores;
  }

  private getSubjectComment(subject: string, score: number): string {
    if (score >= 80) return `Outstanding performance in ${subject}`;
    if (score >= 70) return `Very good work in ${subject}`;
    if (score >= 60) return `Good understanding of ${subject}`;
    if (score >= 50) return `Satisfactory grasp of ${subject}`;
    if (score >= 40) return `Needs more practice in ${subject}`;
    return `Requires additional support in ${subject}`;
  }

  /**
   * Generate a single student result
   */
  private generateStudentResult(studentIndex: number, classIndex: number): StudentResult {
    const className = this.classNames[classIndex % this.classNames.length];
    const abilityFactor = (studentIndex % 20) - 5; // Some students are naturally better

    const scores = this.generateSubjectScores(studentIndex, abilityFactor);
    const scoresArray = Object.values(scores);
    const totalScore = scoresArray.reduce((sum, s) => sum + s.score, 0);
    const averageScore = totalScore / scoresArray.length;

    return {
      studentId: studentIndex + 1,
      admissionNumber: `ADM-2026-${String(studentIndex + 1).padStart(5, '0')}`,
      studentName: this.studentNames[studentIndex % this.studentNames.length],
      className,
      branchName: 'Main Campus',
      branchId: 1,
      classId: classIndex + 1,
      totalSubjects: scoresArray.length,
      averageScore: Math.round(averageScore * 10) / 10,
      averageGrade: this.calculateGrade(Math.round(averageScore)),
      scores,
      subjects: scoresArray.map((s, idx) => ({
        name: this.subjects[idx],
        score: s.score,
        subjectCode: s.subjectCode,
        grade: s.grade,
        rubric: s.rubric,
      })),
    };
  }

  /**
   * Generate class statistics from students data
   */
  private generateClassStats(students: StudentResult[]): ClassStat[] {
    const classMap = new Map<number, StudentResult[]>();

    students.forEach(student => {
      const existing = classMap.get(student.classId) || [];
      existing.push(student);
      classMap.set(student.classId, existing);
    });

    const stats: ClassStat[] = [];

    classMap.forEach((classStudents, classId) => {
      const className = classStudents[0].className;
      const branchName = classStudents[0].branchName;

      const scores = classStudents.map(s => s.averageScore);
      const meanScore = scores.reduce((a, b) => a + b, 0) / scores.length;
      const highestScore = Math.max(...scores);
      const lowestScore = Math.min(...scores);
      const passCount = scores.filter(s => s >= 50).length;

      // Find top student
      const topStudent = classStudents.reduce((top, s) =>
        s.averageScore > top.averageScore ? s : top
      );

      // Subject means
      const subjectMeans: Record<string, number> = {};
      this.subjects.forEach((subject, idx) => {
        const subjectScores = classStudents.map(s => s.scores[subject]?.score || 0);
        subjectMeans[subject] = Math.round(
          (subjectScores.reduce((a, b) => a + b, 0) / classStudents.length) * 10
        ) / 10;
      });

      // Grade distribution
      const gradeDistribution: Record<string, number> = {};
      classStudents.forEach(s => {
        const grade = s.averageGrade;
        gradeDistribution[grade] = (gradeDistribution[grade] || 0) + 1;
      });

      stats.push({
        classId,
        className,
        branchName,
        totalStudents: classStudents.length,
        meanScore: Math.round(meanScore * 10) / 10,
        meanGrade: this.calculateGrade(Math.round(meanScore)),
        highestScore,
        lowestScore,
        passCount,
        passRate: Math.round((passCount / classStudents.length) * 100 * 10) / 10,
        topStudentName: topStudent.studentName,
        topStudentAdmNo: topStudent.admissionNumber,
        topStudentScore: topStudent.averageScore,
        subjectMeans,
        gradeDistribution,
      });
    });

    return stats.sort((a, b) => b.meanScore - a.meanScore);
  }

  /**
   * Generate subject statistics
   */
  private generateSubjectStats(students: StudentResult[]): SubjectStat[] {
    const stats: SubjectStat[] = [];

    this.subjects.forEach((subject, idx) => {
      const subjectScores = students
        .map(s => s.scores[subject])
        .filter(s => s !== undefined);

      if (subjectScores.length === 0) return;

      const scores = subjectScores.map(s => s.score);
      const overallMean = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
      const highestScore = Math.max(...scores);
      const lowestScore = Math.min(...scores);
      const passCount = scores.filter(s => s >= 50).length;

      // Grade distribution
      const gradeDistribution: Record<string, number> = {};
      subjectScores.forEach(s => {
        gradeDistribution[s.grade] = (gradeDistribution[s.grade] || 0) + 1;
      });

      // Class means
      const classMeans: Record<string, number> = {};
      const classMap = new Map<number, number[]>();
      students.forEach(s => {
        const score = s.scores[subject]?.score || 0;
        const existing = classMap.get(s.classId) || [];
        existing.push(score);
        classMap.set(s.classId, existing);
      });

      classMap.forEach((classScores, classId) => {
        const className = students.find(s => s.classId === classId)?.className || `Class ${classId}`;
        classMeans[className] = Math.round(
          (classScores.reduce((a, b) => a + b, 0) / classScores.length) * 10
        ) / 10;
      });

      stats.push({
        subjectName: subject,
        subjectCode: `${subject.substring(0, 3).toUpperCase()}${100 + idx}`,
        overallMean,
        previousMean: overallMean - (Math.random() * 6 - 3), // Simulated previous term
        deviation: Math.round((Math.random() * 6 - 3) * 10) / 10,
        highestScore,
        lowestScore,
        passRate: Math.round((passCount / subjectScores.length) * 100 * 10) / 10,
        gradeDistribution,
        classMeans,
      });
    });

    return stats.sort((a, b) => b.overallMean - a.overallMean);
  }

  /**
   * Generate top performers data
   */
  private generateTopPerformers(students: StudentResult[]): TopPerformers {
    const sorted = [...students].sort((a, b) => b.averageScore - a.averageScore);

    const overallTop = sorted[0];
    const perClassMap = new Map<string, StudentResult>();

    students.forEach(s => {
      const existing = perClassMap.get(s.className);
      if (!existing || s.averageScore > existing.averageScore) {
        perClassMap.set(s.className, s);
      }
    });

    const perClass = Array.from(perClassMap.values()).map(s => ({
      className: s.className,
      studentName: s.studentName,
      admissionNumber: s.admissionNumber,
      score: s.averageScore,
      grade: s.averageGrade,
    }));

    // Find most improved (simulated - compare with hypothetical previous performance)
    const mostImprovedStudent = sorted.find(s => s.averageScore >= 70 && s.averageScore < 85);
    const mostImproved: any = mostImprovedStudent ? {
      studentId: mostImprovedStudent.studentId,
      admissionNumber: mostImprovedStudent.admissionNumber,
      studentName: mostImprovedStudent.studentName,
      className: mostImprovedStudent.className,
      previousScore: Math.round(mostImprovedStudent.averageScore - 10 - Math.random() * 5),
      currentScore: mostImprovedStudent.averageScore,
      improvement: Math.round(10 + Math.random() * 5),
    } : null;

    return {
      overallTop: {
        studentName: overallTop.studentName,
        admissionNumber: overallTop.admissionNumber,
        className: overallTop.className,
        score: overallTop.averageScore,
        grade: overallTop.averageGrade,
      },
      perClass,
      mostImproved,
    };
  }

  /**
   * Generate historical trend data
   */
  private generateHistoricalTrend(overallMean: number): any[] {
    return [
      { label: 'Term 1 2025', overallMean: Math.round((overallMean - 8 - Math.random() * 4) * 10) / 10 },
      { label: 'Term 2 2025', overallMean: Math.round((overallMean - 4 - Math.random() * 3) * 10) / 10 },
      { label: 'Term 3 2025', overallMean: Math.round((overallMean - 2 - Math.random() * 2) * 10) / 10 },
      { label: 'Term 1 2026', overallMean },
    ];
  }

  /**
   * Generate complete exam results data for N students
   */
  generateExamData(studentCount: number = 100): ExamResultsData {
    this.logger.log(`Generating exam data for ${studentCount} students...`);

    // Generate students distributed across classes
    const students: StudentResult[] = [];
    for (let i = 0; i < studentCount; i++) {
      const classIndex = i % this.classNames.length;
      students.push(this.generateStudentResult(i, classIndex));
    }

    // Generate statistics
    const classStats = this.generateClassStats(students);
    const subjectStats = this.generateSubjectStats(students);
    const topPerformers = this.generateTopPerformers(students);

    // Calculate overall metrics
    const overallMean = Math.round(
      (students.reduce((sum, s) => sum + s.averageScore, 0) / students.length) * 10
    ) / 10;

    const overallPassRate = Math.round(
      (students.filter(s => s.averageScore >= 50).length / students.length) * 100 * 10
    ) / 10;

    return {
      meta: {
        examName: 'Term 1 End of Term Examination 2026',
        term: 1,
        year: '2026',
        school: {
          name: 'Test Secondary School',
          address: 'P.O. Box 12345, Nairobi, Kenya | Tel: +254 700 123 456',
          contact: 'info@testschool.ac.ke | www.testschool.ac.ke',
          logo: null,
        },
        generatedDate: new Date().toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
        passThreshold: 50,
      },
      students,
      classStats,
      subjectStats,
      topPerformers,
      historicalTrend: this.generateHistoricalTrend(overallMean),
      overallMean,
      overallPassRate,
      totalStudents: students.length,
    };
  }

  /**
   * Generate exam results PDF
   */
  async generateExamPdf(
    studentCount: number = 100,
    theme: ResultsThemeName = 'forest',
    config?: Partial<ExamReportConfig>,
  ): Promise<Buffer> {
    this.logger.log(`Generating exam results PDF for ${studentCount} students...`);
    const startTime = Date.now();

    const data = this.generateExamData(studentCount);
    const pdfBuffer = await ExamResultsTemplate.generate(data, theme, config);

    const duration = Date.now() - startTime;
    this.logger.log(
      `Successfully generated exam PDF (${studentCount} students) in ${duration}ms`,
    );

    return pdfBuffer;
  }

  /**
   * Save PDF to file system
   */
  async savePdfToFile(pdfBuffer: Buffer, fileName?: string): Promise<string> {
    const timestamp = Date.now();
    const safeFileName = fileName || `exam-report-${timestamp}.pdf`;
    const filePath = path.join(this.outputDir, safeFileName);

    fs.writeFileSync(filePath, pdfBuffer);
    this.logger.log(`Saved exam PDF to: ${filePath}`);

    return filePath;
  }
}
