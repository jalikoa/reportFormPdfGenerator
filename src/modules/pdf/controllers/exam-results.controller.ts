import {
  Controller,
  Get,
  Query,
  Res,
  Logger,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { ExamResultsService } from '../services/exam-results.service';
import type { ResultsThemeName } from '../templates/exam-results.template';

@Controller('exam-results')
export class ExamResultsController {
  private readonly logger = new Logger(ExamResultsController.name);

  constructor(private readonly examResultsService: ExamResultsService) {}

  /**
   * Generate exam results PDF for multiple students
   * Usage: GET /exam-results/generate?count=100&theme=forest&download=true
   */
  @Get('generate')
  @HttpCode(HttpStatus.OK)
  async generateExamPdf(
    @Query('count') count: number = 100,
    @Query('theme') theme: ResultsThemeName = 'forest',
    @Query('download') download: string = 'true',
    @Res() res: Response,
  ): Promise<void> {
    this.logger.log(`Exam Results endpoint: Generating PDF for ${count} students...`);

    try {
      const pdfBuffer = await this.examResultsService.generateExamPdf(count, theme);

      const shouldDownload = download === 'true';
      const fileName = `exam-report-${count}-students-${Date.now()}.pdf`;

      res.set({
        'Content-Type': 'application/pdf',
        'Content-Length': pdfBuffer.length,
        'X-Total-Students': count.toString(),
        'X-Theme': theme,
        ...(shouldDownload
          ? { 'Content-Disposition': `attachment; filename="${fileName}"` }
          : {}),
      });

      res.send(pdfBuffer);
      this.logger.log(`Exam results PDF (${count} students) sent successfully`);

      // Also save to filesystem for verification
      await this.examResultsService.savePdfToFile(pdfBuffer, fileName);
      this.logger.log(`Exam results PDF saved to filesystem`);
    } catch (error) {
      this.logger.error(`Failed to generate exam results PDF: ${error.message}`);
      res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Failed to generate exam results PDF',
        error: error.message,
      });
    }
  }

  /**
   * Generate exam results PDF with amber theme (optimized for your existing amber.pdf)
   * Usage: GET /exam-results/amber?count=100&download=true
   */
  @Get('amber')
  @HttpCode(HttpStatus.OK)
  async generateAmberExamPdf(
    @Query('count') count: number = 100,
    @Query('download') download: string = 'true',
    @Res() res: Response,
  ): Promise<void> {
    this.logger.log(`Amber theme exam results: Generating PDF for ${count} students...`);

    try {
      const pdfBuffer = await this.examResultsService.generateExamPdf(count, 'amber');

      const shouldDownload = download === 'true';
      const fileName = `exam-report-amber-${count}-students-${Date.now()}.pdf`;

      res.set({
        'Content-Type': 'application/pdf',
        'Content-Length': pdfBuffer.length,
        'X-Total-Students': count.toString(),
        'X-Theme': 'amber',
        ...(shouldDownload
          ? { 'Content-Disposition': `attachment; filename="${fileName}"` }
          : {}),
      });

      res.send(pdfBuffer);
      this.logger.log(`Amber theme exam results PDF sent successfully`);

      await this.examResultsService.savePdfToFile(pdfBuffer, fileName);
      this.logger.log(`Amber theme exam results PDF saved to filesystem`);
    } catch (error) {
      this.logger.error(`Failed to generate amber exam results PDF: ${error.message}`);
      res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Failed to generate amber exam results PDF',
        error: error.message,
      });
    }
  }

  /**
   * Quick test endpoint with 10 students for faster testing
   * Usage: GET /exam-results/test-quick?theme=royal
   */
  @Get('test-quick')
  @HttpCode(HttpStatus.OK)
  async testQuickExamPdf(
    @Query('theme') theme: ResultsThemeName = 'royal',
    @Query('download') download: string = 'true',
    @Res() res: Response,
  ): Promise<void> {
    const count = 10;
    this.logger.log(`Quick test: Generating exam PDF for ${count} students with ${theme} theme...`);

    try {
      const pdfBuffer = await this.examResultsService.generateExamPdf(count, theme);

      const shouldDownload = download === 'true';
      const fileName = `exam-report-quick-test-${count}-students-${Date.now()}.pdf`;

      res.set({
        'Content-Type': 'application/pdf',
        'Content-Length': pdfBuffer.length,
        'X-Total-Students': count.toString(),
        'X-Theme': theme,
        ...(shouldDownload
          ? { 'Content-Disposition': `attachment; filename="${fileName}"` }
          : {}),
      });

      res.send(pdfBuffer);
      this.logger.log(`Quick test exam PDF sent successfully`);

      await this.examResultsService.savePdfToFile(pdfBuffer, fileName);
      this.logger.log(`Quick test exam PDF saved to filesystem`);
    } catch (error) {
      this.logger.error(`Failed to generate quick test exam PDF: ${error.message}`);
      res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Failed to generate quick test exam PDF',
        error: error.message,
      });
    }
  }

  /**
   * Health check endpoint
   * Usage: GET /exam-results/health
   */
  @Get('health')
  @HttpCode(HttpStatus.OK)
  healthCheck(): { status: string; timestamp: string; service: string } {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'exam-results',
    };
  }
}
