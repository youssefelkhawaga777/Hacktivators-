import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  EducationalStage,
  ExcelImportRowInput,
  ExcelImportSummary,
  Language,
  ScheduleGroup,
  Student,
} from '../types';
import { translations } from '../translations';
import { storageService } from '../services/storageService';
import { isValidE164Phone, normalizeE164Phone } from '../utils/phoneUtils';
import { getGroupDisplayName } from '../utils/groupTheme';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';

interface ExcelStudentImportModalProps {
  lang: Language;
  students: Student[];
  groups: ScheduleGroup[];
  onClose: () => void;
  onImportSuccess: (summary: ExcelImportSummary) => void;
}

type ColumnMapping = {
  fullName: number;
  studentPhone: number;
  parentPhone: number;
  stage: number;
  classroom: number;
  group: number;
};

type PreviewRow = {
  rowNumber: number;
  fullName: string;
  studentPhone: string;
  parentPhone: string;
  stageRaw: string;
  stage: EducationalStage;
  classroom: string;
  group: string;
  status: 'valid' | 'duplicate' | 'invalid';
  reason?: string;
};

const HEADER_ALIASES: Record<keyof ColumnMapping, string[]> = {
  fullName: ['fullname', 'name', 'studentname', 'الاسم', 'الاسمالكامل', 'اسمالطالب', 'الاسمرباعي'],
  studentPhone: ['studentphone', 'phone', 'mobile', 'هاتفالطالب', 'رقمالطالب', 'تليفونالطالب', 'موبايلالطالب'],
  parentPhone: [
    'parentphone',
    'guardianphone',
    'fatherphone',
    'motherphone',
    'هاتفوليالامر',
    'رقمليالامر',
    'رقموالد',
    'وليالامر',
    'تليفونوليالامر',
  ],
  stage: ['stage', 'educationalstage', 'level', 'المرحلة', 'المرحلةالدراسية', 'المرحلةالتعليمية'],
  classroom: ['classroom', 'class', 'grade', 'فصل', 'الفصل', 'الصف', 'الصفوالفصل'],
  group: ['group', 'team', 'track', 'المجموعة', 'مجموعة', 'الجروب'],
};

function normalizeHeaderToken(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_\-./\\():]+/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

function autoDetectColumns(headers: string[]): ColumnMapping {
  const normalized = headers.map((h) => normalizeHeaderToken(h));
  const findCol = (key: keyof ColumnMapping): number => {
    const aliases = HEADER_ALIASES[key];
    for (let i = 0; i < normalized.length; i += 1) {
      const token = normalized[i];
      if (!token) continue;
      if (aliases.some((alias) => token === alias || token.includes(alias))) {
        return i;
      }
    }
    return -1;
  };

  return {
    fullName: findCol('fullName'),
    studentPhone: findCol('studentPhone'),
    parentPhone: findCol('parentPhone'),
    stage: findCol('stage'),
    classroom: findCol('classroom'),
    group: findCol('group'),
  };
}

function normalizeStageInput(raw: string): EducationalStage | null {
  const val = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
  if (!val) return null;
  if (val.includes('prim') || val.includes('ابتدائ') || val.startsWith('p')) return 'primary';
  if (val.includes('prep') || val.includes('middle') || val.includes('اعدادي') || val.includes('متوسط')) {
    return 'preparatory';
  }
  if (val.includes('sec') || val.includes('high') || val.includes('ثانوي')) return 'secondary';
  return null;
}

export const ExcelStudentImportModal: React.FC<ExcelStudentImportModalProps> = ({
  lang,
  students,
  groups,
  onClose,
  onImportSuccess,
}) => {
  const t = translations[lang];

  const [fileName, setFileName] = useState<string>('');
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [rawRows, setRawRows] = useState<any[][]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({
    fullName: -1,
    studentPhone: -1,
    parentPhone: -1,
    stage: -1,
    classroom: -1,
    group: -1,
  });

  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ExcelImportSummary | null>(null);

  const headers = useMemo<string[]>(() => {
    if (rawRows.length === 0) return [];
    return rawRows[0].map((cell, idx) => {
      const s = String(cell ?? '').trim();
      return s || `${lang === 'ar' ? 'عمود' : 'Column'} ${idx + 1}`;
    });
  }, [rawRows, lang]);

  const dataRows = useMemo(() => {
    if (rawRows.length <= 1) return [];
    return rawRows.slice(1).filter((row) => Array.isArray(row) && row.some((c) => String(c ?? '').trim() !== ''));
  }, [rawRows]);

  const loadSheet = (wb: XLSX.WorkBook, sheetName: string) => {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) return;
    const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' });
    if (!Array.isArray(rows) || rows.length < 2) {
      setParseError(
        lang === 'ar'
          ? 'الملف لا يحتوي على صفوف بيانات صالحة.'
          : 'The selected worksheet does not contain header + data rows.'
      );
      setRawRows(rows || []);
      return;
    }
    setParseError(null);
    setRawRows(rows);
    const hdr = rows[0].map((c) => String(c ?? '').trim());
    setMapping(autoDetectColumns(hdr));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSummary(null);
    setParseError(null);
    setIsParsing(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const names = wb.SheetNames || [];
      if (names.length === 0) {
        setParseError(lang === 'ar' ? 'لم يتم العثور على أوراق عمل داخل الملف.' : 'No worksheets found in file.');
        setIsParsing(false);
        return;
      }
      setFileName(file.name);
      setWorkbook(wb);
      setSheetNames(names);
      setSelectedSheet(names[0]);
      loadSheet(wb, names[0]);
    } catch (err: any) {
      setParseError(err?.message || (lang === 'ar' ? 'تعذر قراءة ملف Excel.' : 'Failed to parse Excel spreadsheet.'));
    } finally {
      setIsParsing(false);
    }
  };

  useEffect(() => {
    if (dataRows.length === 0) {
      setPreviewRows([]);
      return;
    }

    let cancelled = false;
    const runValidation = async () => {
      const existingPhones = new Set<string>();
      const existingNames = new Set<string>();
      for (const st of students) {
        if (st.studentPhone) existingPhones.add(normalizeE164Phone(st.studentPhone));
        if (st.parentPhone) existingPhones.add(normalizeE164Phone(st.parentPhone));
        if (st.fullName) existingNames.add(st.fullName.trim().toLowerCase());
      }

      const validGroupIds = new Set(groups.map((g) => g.id.trim().toUpperCase()));
      const seenPhonesInFile = new Set<string>();
      const seenNamesInFile = new Set<string>();
      const out: PreviewRow[] = [];

      for (let i = 0; i < dataRows.length; i += 1) {
        if (cancelled) return;
        if (i > 0 && i % 400 === 0) {
          await new Promise((r) => setTimeout(r, 0));
        }
        const row = dataRows[i];
        const rowNumber = i + 2;
        const cell = (idx: number) => (idx >= 0 && idx < row.length ? String(row[idx] ?? '').trim() : '');

        const fullName = cell(mapping.fullName);
        const studentPhoneRaw = cell(mapping.studentPhone);
        const parentPhoneRaw = cell(mapping.parentPhone);
        const stageRaw = cell(mapping.stage);
        const classroom = cell(mapping.classroom);
        const groupRaw = cell(mapping.group).toUpperCase();

        const studentPhone = studentPhoneRaw ? normalizeE164Phone(studentPhoneRaw) : '';
        const parentPhone = parentPhoneRaw ? normalizeE164Phone(parentPhoneRaw) : '';
        const stageNormalized = stageRaw ? normalizeStageInput(stageRaw) : 'preparatory';
        const resolvedGroup =
          groupRaw && (validGroupIds.size === 0 || validGroupIds.has(groupRaw)) ? groupRaw : '';

        let status: 'valid' | 'duplicate' | 'invalid' = 'valid';
        let reason: string | undefined;

        if (!fullName || fullName.length < 2) {
          status = 'invalid';
          reason = lang === 'ar' ? 'الاسم مطلوب (حرفين على الأقل)' : 'Full name missing or too short';
        } else if (!parentPhone || !isValidE164Phone(parentPhone)) {
          status = 'invalid';
          reason = lang === 'ar' ? 'هاتف ولي الأمر غير صالح أو مفقود' : 'Parent phone missing or invalid E.164';
        } else if (studentPhoneRaw && !isValidE164Phone(studentPhone)) {
          status = 'invalid';
          reason = lang === 'ar' ? 'هاتف الطالب غير صالح' : 'Student phone invalid format';
        } else if (studentPhone && studentPhone === parentPhone) {
          status = 'invalid';
          reason = lang === 'ar' ? 'تطابق هاتف الطالب وولي الأمر' : 'Student and parent phone match';
        } else if (!classroom) {
          status = 'invalid';
          reason = lang === 'ar' ? 'الفصل الدراسي مطلوب' : 'Classroom missing';
        } else if (stageRaw && !stageNormalized) {
          status = 'invalid';
          reason = lang === 'ar' ? `مرحلة غير معروفة (${stageRaw})` : `Unrecognized stage (${stageRaw})`;
        } else if (groupRaw && validGroupIds.size > 0 && !validGroupIds.has(groupRaw)) {
          status = 'invalid';
          reason = lang === 'ar' ? `مجموعة غير موجودة (${groupRaw})` : `Unknown group (${groupRaw})`;
        } else {
          const nameKey = fullName.trim().toLowerCase();
          if (existingNames.has(nameKey) || seenNamesInFile.has(nameKey)) {
            status = 'duplicate';
            reason = lang === 'ar' ? 'اسم الطالب مسجل مسبقاً' : 'Student name already exists';
          } else if (
            existingPhones.has(parentPhone) ||
            seenPhonesInFile.has(parentPhone) ||
            (studentPhone && (existingPhones.has(studentPhone) || seenPhonesInFile.has(studentPhone)))
          ) {
            status = 'duplicate';
            reason = lang === 'ar' ? 'رقم الهاتف مسجل مسبقاً' : 'Phone number already registered';
          } else {
            seenNamesInFile.add(nameKey);
            seenPhonesInFile.add(parentPhone);
            if (studentPhone) seenPhonesInFile.add(studentPhone);
          }
        }

        out.push({
          rowNumber,
          fullName,
          studentPhone,
          parentPhone,
          stageRaw,
          stage: stageNormalized || 'preparatory',
          classroom,
          group: resolvedGroup,
          status,
          reason,
        });
      }

      if (!cancelled) setPreviewRows(out);
    };

    void runValidation();
    return () => {
      cancelled = true;
    };
  }, [dataRows, mapping, students, groups, lang]);

  const counts = useMemo(() => {
    let valid = 0;
    let duplicate = 0;
    let invalid = 0;
    for (const r of previewRows) {
      if (r.status === 'valid') valid += 1;
      else if (r.status === 'duplicate') duplicate += 1;
      else invalid += 1;
    }
    return { valid, duplicate, invalid };
  }, [previewRows]);

  const handleConfirmImport = async () => {
    const validPayload: ExcelImportRowInput[] = previewRows
      .filter((r) => r.status === 'valid')
      .map((r) => ({
        rowNumber: r.rowNumber,
        fullName: r.fullName,
        studentPhone: r.studentPhone || '',
        parentPhone: r.parentPhone,
        stage: r.stage,
        classroom: r.classroom,
        group: r.group || undefined,
      }));

    if (validPayload.length === 0) return;
    setIsImporting(true);
    setParseError(null);
    const res = await storageService.bulkImportStudents(validPayload);
    setIsImporting(false);

    if (!res.success || !res.summary) {
      setParseError(res.error || (lang === 'ar' ? 'تعذر استيراد البيانات.' : 'Import failed.'));
      return;
    }

    const combinedSummary: ExcelImportSummary = {
      importedCount: res.summary.importedCount,
      skippedDuplicates: [
        ...previewRows
          .filter((r) => r.status === 'duplicate')
          .map((r) => ({ rowNumber: r.rowNumber, fullName: r.fullName, reason: r.reason || 'Duplicate' })),
        ...res.summary.skippedDuplicates,
      ],
      invalidRows: [
        ...previewRows
          .filter((r) => r.status === 'invalid')
          .map((r) => ({ rowNumber: r.rowNumber, fullName: r.fullName, reason: r.reason || 'Invalid' })),
        ...res.summary.invalidRows,
      ],
      importedStudents: res.summary.importedStudents,
    };

    setSummary(combinedSummary);
    onImportSuccess(combinedSummary);
  };

  const stageLabel = (s: EducationalStage) =>
    s === 'primary' ? t.stagePrimary : s === 'preparatory' ? t.stagePrep : t.stageSec;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-[#090f28] border-2 border-cyan-500/40 rounded-2xl p-6 max-w-5xl w-full shadow-2xl relative my-6 space-y-5 max-h-[92vh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={() => {
            if (!isImporting) onClose();
          }}
          disabled={isImporting}
          className="sticky top-0 float-end w-8 h-8 rounded-full bg-slate-800/90 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer z-10"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-500/40 text-cyan-400 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white">{t.excelImportTitle}</h3>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{t.excelImportSubtitle}</p>
          </div>
        </div>

        {/* File Picker & Worksheet Selector */}
        <div className="flex flex-wrap items-center gap-3 bg-[#050814] border border-slate-800 rounded-xl p-4">
          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold cursor-pointer shadow-md">
            {isParsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>{t.excelSelectFileBtn}</span>
            <input
              type="file"
              accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          {fileName && (
            <span className="text-xs font-mono text-cyan-300 bg-cyan-950/50 border border-cyan-700/50 px-3 py-1.5 rounded-lg">
              {fileName}
            </span>
          )}

          {sheetNames.length > 1 && workbook && (
            <select
              value={selectedSheet}
              onChange={(e) => {
                setSelectedSheet(e.target.value);
                loadSheet(workbook, e.target.value);
              }}
              className="px-3 py-2 bg-[#080d22] border border-slate-700 rounded-xl text-xs text-white"
            >
              {sheetNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </div>

        {parseError && (
          <div className="p-3.5 rounded-xl bg-rose-950/70 border border-rose-500/50 text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{parseError}</span>
          </div>
        )}

        {/* Import Completion Summary */}
        {summary && (
          <div className="p-4 rounded-xl bg-emerald-950/50 border border-emerald-500/40 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
              <CheckCircle2 className="w-5 h-5" />
              <span>{t.excelSummaryTitle}</span>
            </div>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="bg-[#050814] border border-emerald-700/40 rounded-lg p-3">
                <div className="text-slate-400">{lang === 'ar' ? 'تم استيرادهم بنجاح' : 'Imported'}</div>
                <div className="text-xl font-black font-mono text-emerald-300">{summary.importedCount}</div>
              </div>
              <div className="bg-[#050814] border border-amber-700/40 rounded-lg p-3">
                <div className="text-slate-400">{t.excelStatusDuplicate}</div>
                <div className="text-xl font-black font-mono text-amber-300">{summary.skippedDuplicates.length}</div>
              </div>
              <div className="bg-[#050814] border border-rose-700/40 rounded-lg p-3">
                <div className="text-slate-400">{t.excelStatusInvalid}</div>
                <div className="text-xl font-black font-mono text-rose-300">{summary.invalidRows.length}</div>
              </div>
            </div>
          </div>
        )}

        {/* Column Mapping Section */}
        {headers.length > 0 && !summary && (
          <div className="bg-[#050814] border border-slate-800 rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-bold text-cyan-300 uppercase tracking-wider">
              {t.excelColumnMappingTitle}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {(
                [
                  ['fullName', t.excelColFullName, true],
                  ['parentPhone', t.excelColParentPhone, true],
                  ['classroom', t.excelColClassroom, true],
                  ['studentPhone', t.excelColStudentPhone, false],
                  ['stage', t.excelColStage, false],
                  ['group', t.excelColGroup, false],
                ] as Array<[keyof ColumnMapping, string, boolean]>
              ).map(([field, label, required]) => (
                <div key={field}>
                  <label className="block font-semibold text-slate-300 mb-1">
                    {label} {required && <span className="text-rose-400">*</span>}
                  </label>
                  <select
                    value={mapping[field]}
                    onChange={(e) =>
                      setMapping((prev) => ({
                        ...prev,
                        [field]: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white"
                  >
                    <option value={-1}>
                      {lang === 'ar' ? '— غير معيّن —' : '— Not Mapped —'}
                    </option>
                    {headers.map((hdr, idx) => (
                      <option key={`${hdr}_${idx}`} value={idx}>
                        {hdr}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pre-Import Preview & Validation Table */}
        {previewRows.length > 0 && !summary && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-white">{t.excelPreviewTitle}</h4>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                  {t.excelStatusValid}: {counts.valid}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/40">
                  {t.excelStatusDuplicate}: {counts.duplicate}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/40">
                  {t.excelStatusInvalid}: {counts.invalid}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-800 rounded-xl max-h-72">
              <table className="w-full text-xs text-left rtl:text-right">
                <thead className="bg-[#050814] text-slate-400 border-b border-slate-800 sticky top-0">
                  <tr>
                    <th className="px-3 py-2.5">#</th>
                    <th className="px-3 py-2.5">{t.excelColFullName}</th>
                    <th className="px-3 py-2.5">{t.excelColStudentPhone}</th>
                    <th className="px-3 py-2.5">{t.excelColParentPhone}</th>
                    <th className="px-3 py-2.5">{t.excelColStage}</th>
                    <th className="px-3 py-2.5">{t.excelColClassroom}</th>
                    <th className="px-3 py-2.5">{t.excelColGroup}</th>
                    <th className="px-3 py-2.5">{t.colStatus}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {previewRows.slice(0, 250).map((row) => (
                    <tr key={row.rowNumber} className="hover:bg-slate-900/40">
                      <td className="px-3 py-2 font-mono text-slate-400">{row.rowNumber}</td>
                      <td className="px-3 py-2 font-bold text-white">{row.fullName || '—'}</td>
                      <td className="px-3 py-2 font-mono text-slate-300" dir="ltr">
                        {row.studentPhone || '—'}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-200" dir="ltr">
                        {row.parentPhone || '—'}
                      </td>
                      <td className="px-3 py-2 text-slate-300">{stageLabel(row.stage)}</td>
                      <td className="px-3 py-2 font-mono text-slate-200">{row.classroom || '—'}</td>
                      <td className="px-3 py-2 font-mono text-cyan-300">
                        {row.group ? getGroupDisplayName(row.group, groups, lang) : lang === 'ar' ? 'تلقائي' : 'Auto'}
                      </td>
                      <td className="px-3 py-2">
                        {row.status === 'valid' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                            {t.excelStatusValid}
                          </span>
                        ) : row.status === 'duplicate' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                            {row.reason || t.excelStatusDuplicate}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-bold">
                            {row.reason || t.excelStatusInvalid}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {previewRows.length > 250 && (
              <p className="text-[11px] text-slate-400">
                {lang === 'ar'
                  ? `يتم معاينة أول 250 صفاً من أصل ${previewRows.length}. سيتم فحص واستيراد جميع الصفوف الصالحة.`
                  : `Showing first 250 of ${previewRows.length} rows in preview. All valid rows will be imported.`}
              </p>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isImporting}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40"
          >
            {summary ? (lang === 'ar' ? 'إغلاق' : 'Close') : t.cancel}
          </button>

          {!summary && (
            <button
              type="button"
              disabled={isImporting || counts.valid === 0}
              onClick={handleConfirmImport}
              className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-40 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shadow-lg"
            >
              {isImporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.excelImportingBtn}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {t.excelConfirmImportBtn} ({counts.valid})
                  </span>
                </>
              )}
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
};
