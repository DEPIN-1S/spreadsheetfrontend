import React from 'react';
import AutoResizeTextarea from './AutoResizeTextarea';
import shifaClinicSeal from '../assets/shifa-clinic-seal.jpg';
import drBasheerSeal from '../assets/dr-basheer-seal.png';

export default function ShifaBottomRow({ diagnosis = '', onDiagnosisChange, showDiagnosis = true }) {
    const hasDiagnosisText = Boolean(String(diagnosis || '').trim());
    const sealsOnly = !showDiagnosis;

    return (
        <div className="grid grid-cols-12 text-[11px]">
            {/* Col 1: Diagnosis */}
            {showDiagnosis && (
                <div className={`${!hasDiagnosisText ? 'shifa-diagnosis-empty print:hidden ' : ''}col-span-6 border-r border-black p-2.5 flex flex-col gap-1.5`}>
                    <div className="font-bold text-[11px] uppercase tracking-wide text-black">Diagnosis</div>
                    <AutoResizeTextarea
                        value={diagnosis}
                        onChange={(e) => onDiagnosisChange && onDiagnosisChange(e.target.value)}
                        placeholder="Type diagnosis..."
                        className="w-full bg-transparent border border-dashed border-gray-300 focus:border-indigo-400 rounded px-1.5 py-1 outline-none text-[11px] font-sans text-black min-h-[60px] leading-snug block"
                    />
                </div>
            )}

            {/* Col 2: Seals (Shifa Clinic Seal & Dr. Basheer Seal) */}
            <div className={`${sealsOnly ? 'col-span-12 gap-10' : `${!hasDiagnosisText ? 'shifa-seals-expand print:col-span-12 ' : ''}col-span-6 gap-6`} p-2.5 flex flex-wrap items-center justify-center min-h-[110px]`}>
                <img
                    src={shifaClinicSeal}
                    alt="Shifa Clinic Seal"
                    className="max-w-[125px] max-h-24 object-contain mix-blend-multiply opacity-90 rotate-2"
                />
                <img
                    src={drBasheerSeal}
                    alt="Dr. Basheer Seal"
                    className="max-w-[175px] max-h-24 object-contain mix-blend-multiply opacity-90 -rotate-3"
                />
            </div>
        </div>
    );
}
