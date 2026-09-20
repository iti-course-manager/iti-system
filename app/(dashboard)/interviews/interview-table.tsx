"use client";

import { useState, useMemo } from "react";
import { processApplicantStatus } from "./actions";

type Applicant = {
  id: string;
  name: string;
  phone: string;
  course: string;
  round: string;
};

export function InterviewTable({ initialApplicants }: { initialApplicants: Applicant[] }) {
  const [applicants, setApplicants] = useState<Applicant[]>(initialApplicants);
  const [selectedRound, setSelectedRound] = useState<string>("All");
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [isProcessing, setIsProcessing] = useState<string | null>(null);

  const rounds = useMemo(() => {
    const uniqueRounds = Array.from(new Set(initialApplicants.map(a => a.round).filter(Boolean)));
    return ["All", ...uniqueRounds];
  }, [initialApplicants]);

  const filteredApplicants = useMemo(() => {
    if (selectedRound === "All") return applicants;
    return applicants.filter(a => a.round === selectedRound);
  }, [applicants, selectedRound]);

  const handleStatus = async (applicant: Applicant, status: "Pass" | "Fail") => {
    setIsProcessing(applicant.id);
    setMessage(null);
    
    const result = await processApplicantStatus(applicant, status);
    
    if (result.success) {
      setApplicants(prev => prev.filter(a => a.id !== applicant.id));
      setMessage({ text: result.message || "", type: "success" });
    } else {
      setMessage({ text: result.error || "An error occurred", type: "error" });
    }
    
    setIsProcessing(null);
    
    // Clear success message after 3 seconds
    if (result.success) {
      setTimeout(() => setMessage(null), 3000);
    }
  };

  return (
    <div className="space-y-4">
      {message && (
        <div className={`p-4 rounded-md text-sm ${message.type === "success" ? "bg-green-900/50 border border-green-900 text-green-200" : "bg-red-900/50 border border-red-900 text-red-200"}`}>
          {message.text}
        </div>
      )}

      <div className="flex items-center gap-4 bg-slate-900 p-4 rounded-xl border border-slate-800">
        <label htmlFor="roundFilter" className="text-sm font-medium text-slate-300">Filter by Round:</label>
        <select
          id="roundFilter"
          value={selectedRound}
          onChange={(e) => setSelectedRound(e.target.value)}
          className="border border-slate-700 bg-slate-950 text-slate-100 rounded-md py-1.5 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-accent"
        >
          {rounds.map(round => (
            <option key={round} value={round}>{round}</option>
          ))}
        </select>
      </div>

      <div className="bg-slate-900 rounded-xl border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left text-slate-300">
            <thead className="text-xs text-slate-400 uppercase bg-slate-950 border-b border-slate-800">
              <tr>
                <th className="px-6 py-4 font-medium">Name</th>
                <th className="px-6 py-4 font-medium">Phone Number</th>
                <th className="px-6 py-4 font-medium">Selected Course</th>
                <th className="px-6 py-4 font-medium">Round</th>
                <th className="px-6 py-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredApplicants.length > 0 ? (
                filteredApplicants.map(applicant => (
                  <tr key={applicant.id} className="border-b border-slate-800 last:border-0 hover:bg-slate-800/50 transition-colors">
                    <td className="px-6 py-4 font-medium text-slate-100">{applicant.name}</td>
                    <td className="px-6 py-4">{applicant.phone}</td>
                    <td className="px-6 py-4">{applicant.course}</td>
                    <td className="px-6 py-4">{applicant.round}</td>
                    <td className="px-6 py-4 text-right space-x-2">
                      <button
                        onClick={() => handleStatus(applicant, "Pass")}
                        disabled={isProcessing === applicant.id}
                        className="inline-flex items-center justify-center rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500 bg-green-900/50 border border-green-800 text-green-200 hover:bg-green-800 disabled:opacity-50 disabled:pointer-events-none h-8 px-3"
                      >
                        Pass
                      </button>
                      <button
                        onClick={() => handleStatus(applicant, "Fail")}
                        disabled={isProcessing === applicant.id}
                        className="inline-flex items-center justify-center rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent bg-accent text-white hover:bg-red-800 disabled:opacity-50 disabled:pointer-events-none h-8 px-3"
                      >
                        Fail
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                    No applicants found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
