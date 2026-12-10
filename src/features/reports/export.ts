/**
 * Report file generation and sharing.
 *
 * Both formats are written into the app's cache directory and then handed to
 * the system share sheet, so the user can send them anywhere (Drive, email,
 * a chat with an LLM) without the app needing storage permissions.
 */

import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { ReportData } from '@/types';
import { buildMarkdownReport, markdownFileName } from './markdown';
import { buildPdfHtml, pdfFileName } from './pdf';

/** Subdirectory of the cache used for generated reports. */
const REPORT_DIR = 'reports';

export interface ExportedFile {
  uri: string;
  fileName: string;
  mimeType: string;
}

function reportsDirectory(): Directory {
  const directory = new Directory(Paths.cache, REPORT_DIR);
  if (!directory.exists) directory.create({ intermediates: true });
  return directory;
}

/** Write the LLM-friendly Markdown document and return its location. */
export async function exportMarkdown(report: ReportData): Promise<ExportedFile> {
  const fileName = markdownFileName(report);
  const file = new File(reportsDirectory(), fileName);
  // Overwrite rather than append: regenerating a report replaces it.
  if (file.exists) file.delete();
  file.create({ intermediates: true, overwrite: true });
  await file.write(buildMarkdownReport(report));

  return { uri: file.uri, fileName, mimeType: 'text/markdown' };
}

/** Render the premium PDF and return its location. */
export async function exportPdf(report: ReportData): Promise<ExportedFile> {
  const { uri } = await Print.printToFileAsync({
    html: buildPdfHtml(report),
    base64: false,
    // A4 at 72dpi. Explicit so the layout does not depend on printer defaults.
    width: 595,
    height: 842,
  });

  // `printToFileAsync` writes to a temporary name; move it somewhere the share
  // sheet will show a meaningful filename.
  const fileName = pdfFileName(report);
  const source = new File(uri);
  const destination = new File(reportsDirectory(), fileName);
  if (destination.exists) destination.delete();
  await source.move(destination);

  return { uri: destination.uri, fileName, mimeType: 'application/pdf' };
}

/**
 * Hand a generated file to the system share sheet. Returns false when sharing
 * is unavailable, so the caller can tell the user where the file was written
 * instead of failing silently.
 */
export async function shareFile(file: ExportedFile): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(file.uri, {
    mimeType: file.mimeType,
    dialogTitle: file.fileName,
    UTI: file.mimeType === 'application/pdf' ? 'com.adobe.pdf' : 'net.daringfireball.markdown',
  });
  return true;
}

/** Remove previously generated reports. Offered in settings. */
export function clearGeneratedReports(): void {
  const directory = new Directory(Paths.cache, REPORT_DIR);
  if (directory.exists) directory.delete();
}

/** Files currently sitting in the report cache. */
export function listGeneratedReports(): { fileName: string; uri: string }[] {
  const directory = new Directory(Paths.cache, REPORT_DIR);
  if (!directory.exists) return [];
  return directory
    .list()
    .filter((entry): entry is File => entry instanceof File)
    .map((file) => ({ fileName: file.name, uri: file.uri }));
}
