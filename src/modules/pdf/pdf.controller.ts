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
import { PdfService } from './pdf.service';
import type { ThemeName } from './templates/report-form.template';

@Controller('pdf')
export class PdfController {
  private readonly logger = new Logger(PdfController.name);

  constructor(private readonly pdfService: PdfService) {}

  /**
   * Test endpoint: Generate and download a single PDF (1 student, 12 subjects)
   * Usage: GET /pdf/test-one?theme=forest&download=true
   */
  @Get('test-one')
  @HttpCode(HttpStatus.OK)
  async testSinglePdf(
    @Query('theme') theme: ThemeName = 'forest',
    @Query('download') download: string = 'true',
    @Res() res: Response,
  ): Promise<void> {
    this.logger.log('Test endpoint: Generating single PDF (1 student, 12 subjects)...');

    try {
      const pdfBuffer = await this.pdfService.generateSinglePdf(1, theme);

      const shouldDownload = download === 'true';
      const fileName = `test-report-single-${Date.now()}.pdf`;

      res.set({
        'Content-Type': 'application/pdf',
        'Content-Length': pdfBuffer.length,
        ...(shouldDownload
          ? { 'Content-Disposition': `attachment; filename="${fileName}"` }
          : {}),
      });

      res.send(pdfBuffer);
      this.logger.log(`Single PDF sent successfully`);
    } catch (error) {
      this.logger.error(`Failed to generate single PDF: ${error.message}`);
      res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Failed to generate PDF',
        error: error.message,
      });
    }
  }

  /**
   * Test endpoint: Generate 5 separate PDFs (sends first one, saves all)
   * Usage: GET /pdf/test-five?theme=royal&download=true
   */
  @Get('test-five')
  @HttpCode(HttpStatus.OK)
  async testFivePdfs(
    @Query('theme') theme: ThemeName = 'royal',
    @Query('download') download: string = 'true',
    @Res() res: Response,
  ): Promise<void> {
    this.logger.log('Test endpoint: Generating 5 PDFs...');

    try {
      const pdfBuffers = await this.pdfService.generateMultiplePdfs(5, theme);

      const shouldDownload = download === 'true';
      const fileName = `test-report-batch-${Date.now()}.pdf`;

      res.set({
        'Content-Type': 'application/pdf',
        'Content-Length': pdfBuffers[0].length,
        'X-Total-Generated': pdfBuffers.length.toString(),
        ...(shouldDownload
          ? { 'Content-Disposition': `attachment; filename="${fileName}"` }
          : {}),
      });

      res.send(pdfBuffers[0]);
      this.logger.log(`5 PDFs generated, sent first one as sample`);

      // Save all 5 to filesystem for verification
      await Promise.all(
        pdfBuffers.map((buffer, idx) =>
          this.pdfService.savePdfToFile(
            buffer,
            `test-batch-report-${idx + 1}-${Date.now()}.pdf`,
          ),
        ),
      );
      this.logger.log('All 5 PDFs saved to filesystem');
    } catch (error) {
      this.logger.error(`Failed to generate 5 PDFs: ${error.message}`);
      res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Failed to generate PDFs',
        error: error.message,
      });
    }
  }

  /**
   * Test endpoint: Generate combined PDF with 10+ students (one page per student)
   * Usage: GET /pdf/test-combined?count=12&theme=forest&download=true
   */
  @Get('test-combined')
  @HttpCode(HttpStatus.OK)
  async testCombinedPdf(
    @Query('count') count: number = 12,
    @Query('theme') theme: ThemeName = 'forest',
    @Query('download') download: string = 'true',
    @Res() res: Response,
  ): Promise<void> {
    this.logger.log(`Test endpoint: Generating combined PDF with ${count} students...`);

    try {
      const pdfBuffer = await this.pdfService.generateCombinedPdf(count, theme);

      const shouldDownload = download === 'true';
      const fileName = `test-report-combined-${count}-students-${Date.now()}.pdf`;

      res.set({
        'Content-Type': 'application/pdf',
        'Content-Length': pdfBuffer.length,
        'X-Total-Students': count.toString(),
        ...(shouldDownload
          ? { 'Content-Disposition': `attachment; filename="${fileName}"` }
          : {}),
      });

      res.send(pdfBuffer);
      this.logger.log(`Combined PDF (${count} students) sent successfully`);

      // Also save to filesystem
      await this.pdfService.savePdfToFile(pdfBuffer, fileName);
      this.logger.log(`Combined PDF saved to filesystem`);
    } catch (error) {
      this.logger.error(`Failed to generate combined PDF: ${error.message}`);
      res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Failed to generate combined PDF',
        error: error.message,
      });
    }
  }

  /**
   * Health check endpoint
   * Usage: GET /pdf/health
   */
  @Get('health')
  @HttpCode(HttpStatus.OK)
  healthCheck(): { status: string; timestamp: string } {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }
}
