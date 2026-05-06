import { Module } from '@nestjs/common';
import { PdfController } from './pdf.controller';
import { PdfService } from './pdf.service';
import { ExamResultsController } from './controllers/exam-results.controller';
import { ExamResultsService } from './services/exam-results.service';

@Module({
  controllers: [PdfController, ExamResultsController],
  providers: [PdfService, ExamResultsService],
  exports: [PdfService, ExamResultsService],
})
export class PdfModule {}
